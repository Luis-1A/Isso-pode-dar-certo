import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type {
  Ingredient,
  IngredientUnit,
  Order,
  Product,
  ProductRecipe,
  ProductRecipeItem,
  StockMovement,
  StockMovementType,
} from '../../types/domain';
import { createId } from '../../utils/formatters';

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapIngredientDoc(id: string, data: Record<string, unknown>): Ingredient {
  return {
    id,
    name: String(data.name ?? ''),
    category: String(data.category ?? 'Insumos'),
    unit: (data.unit as IngredientUnit) ?? 'g',
    quantityAvailable: Number(data.quantityAvailable ?? 0),
    minStock: Number(data.minStock ?? 0),
    unitCost: Number(data.unitCost ?? 0),
    supplier: String(data.supplier ?? ''),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

function mapMovementDoc(id: string, data: Record<string, unknown>): StockMovement {
  return {
    id,
    ingredientId: String(data.ingredientId ?? ''),
    ingredientName: String(data.ingredientName ?? ''),
    type: (data.type as StockMovementType) ?? 'adjustment',
    quantityDelta: Number(data.quantityDelta ?? 0),
    previousQuantity: Number(data.previousQuantity ?? 0),
    newQuantity: Number(data.newQuantity ?? 0),
    unit: (data.unit as IngredientUnit) ?? 'g',
    reason: String(data.reason ?? ''),
    orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
    actorUid: String(data.actorUid ?? ''),
    actorEmail: typeof data.actorEmail === 'string' ? data.actorEmail : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

function mapRecipeDoc(id: string, data: Record<string, unknown>): ProductRecipe {
  return {
    productId: String(data.productId ?? id),
    productName: String(data.productName ?? ''),
    items: Array.isArray(data.items) ? (data.items as ProductRecipeItem[]) : [],
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export interface LowStockAlertItem {
  ingredient: Ingredient;
  severity: 'zero' | 'low';
  impactedProductIds: string[];
  impactedProductNames: string[];
}

export function computeOrderStockRequirements(
  order: Pick<Order, 'items'>,
  recipes: ReadonlyArray<ProductRecipe>,
  productsByName?: Map<string, Product>
): Map<string, number> {
  const recipesByProductId = new Map(recipes.map((r) => [r.productId, r]));
  const requirements = new Map<string, number>();

  for (const item of order.items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const flavorCount = Math.max(1, Array.isArray(item.flavors) ? item.flavors.length : 1);

    // Se houver múltiplos sabores, tenta resolver cada sabor para dividir proporcionalmente a ficha técnica
    const matchedFlavorRecipes: ProductRecipe[] = [];
    if (productsByName && Array.isArray(item.flavors) && item.flavors.length > 0) {
      for (const flavorName of item.flavors) {
        const prod = productsByName.get(flavorName.trim().toLowerCase());
        if (prod) {
          const rec = recipesByProductId.get(prod.id);
          if (rec && rec.items.length > 0) {
            matchedFlavorRecipes.push(rec);
          }
        }
      }
    }

    if (matchedFlavorRecipes.length > 0) {
      const share = qty / Math.max(flavorCount, matchedFlavorRecipes.length);
      for (const rec of matchedFlavorRecipes) {
        for (const rItem of rec.items) {
          const needed = Number((rItem.quantityPerUnit * share).toFixed(4));
          if (needed > 0) {
            requirements.set(
              rItem.ingredientId,
              Number(((requirements.get(rItem.ingredientId) ?? 0) + needed).toFixed(4))
            );
          }
        }
      }
    } else {
      const baseRecipe = recipesByProductId.get(item.productId);
      if (!baseRecipe || baseRecipe.items.length === 0) continue;
      for (const rItem of baseRecipe.items) {
        const needed = Number((rItem.quantityPerUnit * qty).toFixed(4));
        if (needed > 0) {
          requirements.set(
            rItem.ingredientId,
            Number(((requirements.get(rItem.ingredientId) ?? 0) + needed).toFixed(4))
          );
        }
      }
    }
  }

  return requirements;
}

export function buildLowStockAlerts(
  ingredients: ReadonlyArray<Ingredient>,
  recipes: ReadonlyArray<ProductRecipe>,
  products: ReadonlyArray<Product>
): LowStockAlertItem[] {
  const productsById = new Map(products.map((p) => [p.id, p]));
  const alerts: LowStockAlertItem[] = [];

  for (const ing of ingredients) {
    if (ing.status !== 'active') continue;
    const isZero = ing.quantityAvailable <= 0;
    const isLow = ing.quantityAvailable <= ing.minStock;
    if (!isZero && !isLow) continue;

    const impactedRecipes = recipes.filter((r) =>
      r.items.some((it) => it.ingredientId === ing.id)
    );
    const impactedProductIds = impactedRecipes.map((r) => r.productId);
    const impactedProductNames = impactedRecipes.map(
      (r) => productsById.get(r.productId)?.name || r.productName
    );

    alerts.push({
      ingredient: ing,
      severity: isZero ? 'zero' : 'low',
      impactedProductIds,
      impactedProductNames,
    });
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'zero' ? -1 : 1;
    return a.ingredient.quantityAvailable - b.ingredient.quantityAvailable;
  });
}

export const inventoryService = {
  subscribeIngredients(onData: (items: Ingredient[]) => void): Unsubscribe {
    const q = query(collection(db, 'ingredients'), orderBy('name', 'asc'), limit(300));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapIngredientDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'ingredients')
    );
  },

  subscribeMovements(onData: (items: StockMovement[]) => void, maxRows = 150): Unsubscribe {
    const q = query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapMovementDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'stockMovements')
    );
  },

  subscribeRecipes(onData: (recipes: ProductRecipe[]) => void): Unsubscribe {
    const q = query(collection(db, 'productRecipes'), limit(300));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapRecipeDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'productRecipes')
    );
  },

  async saveIngredient(
    input: Omit<Ingredient, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<string> {
    const id = input.id && input.id.trim() ? input.id.trim() : createId('ing');
    const isNew = !input.id;
    const payload = {
      name: input.name.trim(),
      category: input.category.trim() || 'Insumos',
      unit: input.unit,
      quantityAvailable: Math.max(0, Number(input.quantityAvailable) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      unitCost: Math.max(0, Number(input.unitCost) || 0),
      supplier: input.supplier.trim(),
      status: input.status,
      updatedAt: serverTimestamp(),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    };

    try {
      if (isNew) {
        await setDoc(doc(db, 'ingredients', id), payload);
      } else {
        await updateDoc(doc(db, 'ingredients', id), payload);
      }
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `ingredients/${id}`);
    }
  },

  async deleteIngredient(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'ingredients', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `ingredients/${id}`);
    }
  },

  async saveProductRecipe(recipe: Omit<ProductRecipe, 'updatedAt'>): Promise<void> {
    try {
      await setDoc(doc(db, 'productRecipes', recipe.productId), {
        productId: recipe.productId,
        productName: recipe.productName.trim().slice(0, 100),
        items: recipe.items
          .filter((it) => it.ingredientId && Number(it.quantityPerUnit) > 0)
          .slice(0, 40)
          .map((it) => ({
            ingredientId: it.ingredientId,
            ingredientName: it.ingredientName,
            quantityPerUnit: Number(it.quantityPerUnit),
            unit: it.unit,
          })),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `productRecipes/${recipe.productId}`);
    }
  },

  async registerManualMovement(params: {
    ingredientId: string;
    type: Exclude<StockMovementType, 'order_deduction' | 'order_reversal'>;
    quantity: number;
    reason: string;
    actorUid: string;
    actorEmail?: string;
  }): Promise<void> {
    const cleanQty = Math.max(0, Number(params.quantity) || 0);
    if (cleanQty <= 0 && params.type !== 'adjustment') {
      throw new Error('Informe uma quantidade positiva para a movimentação.');
    }

    const ingRef = doc(db, 'ingredients', params.ingredientId);
    const movId = createId('mov');
    const movRef = doc(db, 'stockMovements', movId);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ingRef);
        if (!snap.exists()) {
          throw new Error('Ingrediente não encontrado.');
        }
        const data = snap.data();
        const prevQty = Math.max(0, Number(data.quantityAvailable ?? 0));
        let nextQty: number;
        if (params.type === 'entry') {
          nextQty = Number((prevQty + cleanQty).toFixed(3));
        } else if (params.type === 'adjustment') {
          nextQty = Math.max(0, Number(cleanQty.toFixed(3)));
        } else {
          nextQty = Math.max(0, Number((prevQty - cleanQty).toFixed(3)));
        }

        const delta = Number((nextQty - prevQty).toFixed(3));
        tx.update(ingRef, {
          quantityAvailable: nextQty,
          updatedAt: serverTimestamp(),
        });
        tx.set(movRef, {
          ingredientId: params.ingredientId,
          ingredientName: String(data.name ?? 'Insumo'),
          type: params.type,
          quantityDelta: delta,
          previousQuantity: prevQty,
          newQuantity: nextQty,
          unit: (data.unit as IngredientUnit) ?? 'g',
          reason: params.reason.trim().slice(0, 200) || 'Movimentação manual de estoque',
          actorUid: params.actorUid,
          ...(params.actorEmail ? { actorEmail: params.actorEmail } : {}),
          createdAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `ingredients/${params.ingredientId}`);
    }
  },

  async applyOrderStockDeduction(params: {
    order: Order;
    actorUid: string;
    actorEmail?: string;
  }): Promise<{ applied: boolean; depletedIngredientIds: string[] }> {
    const { order, actorUid, actorEmail } = params;
    const [recipesSnap, productsSnap] = await Promise.all([
      getDocs(collection(db, 'productRecipes')),
      getDocs(collection(db, 'products')),
    ]);

    const recipes = recipesSnap.docs.map((d) => mapRecipeDoc(d.id, d.data()));
    const productsByName = new Map<string, Product>();
    productsSnap.docs.forEach((d) => {
      const p = { ...(d.data() as Omit<Product, 'id'>), id: d.id };
      productsByName.set(p.name.trim().toLowerCase(), p);
    });

    const requirements = computeOrderStockRequirements(order, recipes, productsByName);
    if (requirements.size === 0) {
      return { applied: false, depletedIngredientIds: [] };
    }

    const markerRef = doc(db, 'stockOrderMarkers', order.id);
    const depletedIngredientIds: string[] = [];
    let applied = false;

    try {
      await runTransaction(db, async (tx) => {
        const markerSnap = await tx.get(markerRef);
        if (markerSnap.exists() && markerSnap.data().deducted === true) {
          return; // Idempotente: baixa já executada para este pedido
        }

        const ingEntries = Array.from(requirements.entries());
        const ingRefs = ingEntries.map(([id]) => doc(db, 'ingredients', id));
        const ingSnaps = await Promise.all(ingRefs.map((ref) => tx.get(ref)));

        ingSnaps.forEach((snap, idx) => {
          if (!snap.exists()) return;
          const [ingredientId, reqQty] = ingEntries[idx];
          const data = snap.data();
          const prevQty = Math.max(0, Number(data.quantityAvailable ?? 0));
          const nextQty = Math.max(0, Number((prevQty - reqQty).toFixed(3)));
          const delta = Number((nextQty - prevQty).toFixed(3));

          tx.update(ingRefs[idx], {
            quantityAvailable: nextQty,
            updatedAt: serverTimestamp(),
          });

          const movId = `ord_ded_${order.id}_${ingredientId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
          tx.set(doc(db, 'stockMovements', movId), {
            ingredientId,
            ingredientName: String(data.name ?? ingredientId),
            type: 'order_deduction',
            quantityDelta: delta,
            previousQuantity: prevQty,
            newQuantity: nextQty,
            unit: (data.unit as IngredientUnit) ?? 'g',
            reason: `Baixa automática do pedido ${order.trackingCode}`,
            orderId: order.id,
            actorUid,
            ...(actorEmail ? { actorEmail } : {}),
            createdAt: serverTimestamp(),
          });

          if (nextQty <= 0) {
            depletedIngredientIds.push(ingredientId);
          }
        });

        tx.set(markerRef, {
          orderId: order.id,
          deducted: true,
          reversed: false,
          updatedAt: serverTimestamp(),
        });
        applied = true;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stockOrderMarkers/${order.id}`);
    }

    return { applied, depletedIngredientIds };
  },

  async reverseOrderStockDeduction(params: {
    order: Order;
    actorUid: string;
    actorEmail?: string;
  }): Promise<boolean> {
    const { order, actorUid, actorEmail } = params;
    const markerRef = doc(db, 'stockOrderMarkers', order.id);

    const [recipesSnap, productsSnap] = await Promise.all([
      getDocs(collection(db, 'productRecipes')),
      getDocs(collection(db, 'products')),
    ]);
    const recipes = recipesSnap.docs.map((d) => mapRecipeDoc(d.id, d.data()));
    const productsByName = new Map<string, Product>();
    productsSnap.docs.forEach((d) => {
      const p = { ...(d.data() as Omit<Product, 'id'>), id: d.id };
      productsByName.set(p.name.trim().toLowerCase(), p);
    });
    const requirements = computeOrderStockRequirements(order, recipes, productsByName);
    if (requirements.size === 0) return false;

    let reversed = false;
    try {
      await runTransaction(db, async (tx) => {
        const markerSnap = await tx.get(markerRef);
        if (!markerSnap.exists()) return;
        const markerData = markerSnap.data();
        if (markerData.deducted !== true || markerData.reversed === true) return;

        const ingEntries = Array.from(requirements.entries());
        const ingRefs = ingEntries.map(([id]) => doc(db, 'ingredients', id));
        const ingSnaps = await Promise.all(ingRefs.map((ref) => tx.get(ref)));

        ingSnaps.forEach((snap, idx) => {
          if (!snap.exists()) return;
          const [ingredientId, reqQty] = ingEntries[idx];
          const data = snap.data();
          const prevQty = Math.max(0, Number(data.quantityAvailable ?? 0));
          const nextQty = Number((prevQty + reqQty).toFixed(3));

          tx.update(ingRefs[idx], {
            quantityAvailable: nextQty,
            updatedAt: serverTimestamp(),
          });

          const movId = `ord_rev_${order.id}_${ingredientId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
          tx.set(doc(db, 'stockMovements', movId), {
            ingredientId,
            ingredientName: String(data.name ?? ingredientId),
            type: 'order_reversal',
            quantityDelta: Number(reqQty.toFixed(3)),
            previousQuantity: prevQty,
            newQuantity: nextQty,
            unit: (data.unit as IngredientUnit) ?? 'g',
            reason: `Estorno automático por cancelamento/recusa (${order.trackingCode})`,
            orderId: order.id,
            actorUid,
            ...(actorEmail ? { actorEmail } : {}),
            createdAt: serverTimestamp(),
          });
        });

        tx.update(markerRef, {
          reversed: true,
          updatedAt: serverTimestamp(),
        });
        reversed = true;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stockOrderMarkers/${order.id}`);
    }

    return reversed;
  },
};
