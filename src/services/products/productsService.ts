import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Category, Product } from '../../types/domain';
import { SEED_CATEGORIES, SEED_COUPONS, SEED_DELIVERERS, SEED_PRODUCTS } from '../seed/initialCatalog';
import { businessConfig } from '../../config/business';
import { toFirestoreSettingsPayload } from '../settings/settingsService';

export const productsService = {
  subscribeCategories(onData: (categories: Category[]) => void): Unsubscribe {
    const q = query(collection(db, 'categories'), orderBy('order', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          onData(SEED_CATEGORIES);
          return;
        }
        const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'categories')
    );
  },

  subscribeProducts(onData: (products: Product[]) => void): Unsubscribe {
    const q = query(collection(db, 'products'), orderBy('name', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          onData(SEED_PRODUCTS);
          return;
        }
        const items = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .sort((a, b) => {
            const orderDiff = (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
            if (orderDiff !== 0) return orderDiff;
            return a.name.localeCompare(b.name, 'pt-BR');
          });
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'products')
    );
  },

  async createCategory(category: Omit<Category, 'createdAt' | 'updatedAt'>): Promise<void> {
    try {
      await setDoc(doc(db, 'categories', category.id), {
        name: category.name.trim().slice(0, 60),
        slug: category.slug.trim().slice(0, 64),
        order: Number(category.order),
        active: Boolean(category.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `categories/${category.id}`);
    }
  },

  async updateCategory(category: Category): Promise<void> {
    try {
      await updateDoc(doc(db, 'categories', category.id), {
        name: category.name.trim().slice(0, 60),
        slug: category.slug.trim().slice(0, 64),
        order: Number(category.order),
        active: Boolean(category.active),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `categories/${category.id}`);
    }
  },

  async reorderCategories(categories: Category[]): Promise<void> {
    try {
      const batch = writeBatch(db);
      categories.forEach((cat, idx) => {
        batch.update(doc(db, 'categories', cat.id), {
          order: idx + 1,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'categories/reorder');
    }
  },

  async reorderProducts(products: Product[]): Promise<void> {
    try {
      const batch = writeBatch(db);
      products.forEach((prod, idx) => {
        batch.update(doc(db, 'products', prod.id), {
          displayOrder: idx + 1,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'products/reorder');
    }
  },

  async saveProduct(product: Product, isNew: boolean): Promise<void> {
    const path = `products/${product.id}`;
    try {
      const payload = {
        name: product.name,
        slug: product.slug,
        categoryId: product.categoryId,
        description: product.description,
        imageUrl: product.imageUrl,
        basePrice: Number(product.basePrice),
        ...(typeof product.displayOrder === 'number'
          ? { displayOrder: Math.max(0, Math.min(10000, Math.round(product.displayOrder))) }
          : {}),
        active: product.active,
        available: product.available,
        featured: product.featured,
        allowMultipleFlavors: product.allowMultipleFlavors,
        maxFlavors: Number(product.maxFlavors),
        flavorPricingRule: product.flavorPricingRule,
        sizes: product.sizes,
        addons: product.addons,
        removableIngredients: product.removableIngredients,
        updatedAt: serverTimestamp(),
      };

      if (isNew) {
        await setDoc(doc(db, 'products', product.id), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'products', product.id), payload);
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  },

  async deleteProduct(productId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'products', productId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
    }
  },

  async applyPizzaSuasDemoCatalog(): Promise<{ categoriesAdded: number; productsAdded: number }> {
    try {
      const [existingCategoriesSnap, existingProductsSnap, existingCouponsSnap] = await Promise.all([
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'coupons')),
      ]);

      const existingCategoryIds = new Set(existingCategoriesSnap.docs.map((d) => d.id));
      const existingProductIds = new Set(existingProductsSnap.docs.map((d) => d.id));
      const existingCouponIds = new Set(existingCouponsSnap.docs.map((d) => d.id));

      let categoriesAdded = 0;
      const missingCategories = SEED_CATEGORIES.filter((cat) => !existingCategoryIds.has(cat.id));
      if (missingCategories.length > 0) {
        const categoriesBatch = writeBatch(db);
        for (const cat of missingCategories) {
          categoriesBatch.set(doc(db, 'categories', cat.id), {
            name: cat.name,
            slug: cat.slug,
            order: cat.order,
            active: cat.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          categoriesAdded++;
        }
        await categoriesBatch.commit();
      }

      let productsAdded = 0;
      const missingProducts = SEED_PRODUCTS.filter((p) => !existingProductIds.has(p.id));
      const missingCoupons = SEED_COUPONS.filter((c) => !existingCouponIds.has(c.id));

      if (missingProducts.length > 0 || missingCoupons.length > 0) {
        const restBatch = writeBatch(db);
        for (const prod of missingProducts) {
          restBatch.set(doc(db, 'products', prod.id), {
            name: prod.name,
            slug: prod.slug,
            categoryId: prod.categoryId,
            description: prod.description,
            imageUrl: prod.imageUrl,
            basePrice: prod.basePrice,
            active: prod.active,
            available: prod.available,
            featured: prod.featured,
            allowMultipleFlavors: prod.allowMultipleFlavors,
            maxFlavors: prod.maxFlavors,
            flavorPricingRule: prod.flavorPricingRule,
            sizes: prod.sizes,
            addons: prod.addons,
            removableIngredients: prod.removableIngredients,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          productsAdded++;
        }
        for (const coupon of missingCoupons) {
          restBatch.set(doc(db, 'coupons', coupon.id), {
            code: coupon.code,
            discountType: coupon.discountType,
            value: coupon.value,
            minOrderValue: coupon.minOrderValue,
            maxUses: coupon.maxUses,
            usedCount: coupon.usedCount,
            active: coupon.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await restBatch.commit();
      }

      return { categoriesAdded, productsAdded };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seed/pizza-suas');
    }
  },

  async ensureInitialSeedForAdmin(): Promise<boolean> {
    try {
      const [
        existingCategoriesSnap,
        existingProductsSnap,
        existingCouponsSnap,
        existingDeliverersSnap,
        existingSettingsSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'coupons')),
        getDocs(collection(db, 'deliverers')),
        getDoc(doc(db, 'storeSettings', 'public')),
      ]);

      const existingCategoryIds = new Set(existingCategoriesSnap.docs.map((d) => d.id));
      const existingProductIds = new Set(existingProductsSnap.docs.map((d) => d.id));
      const existingCouponIds = new Set(existingCouponsSnap.docs.map((d) => d.id));
      const existingDelivererIds = new Set(existingDeliverersSnap.docs.map((d) => d.id));

      // Passo 1: garantir todas as categorias base da PIZZA SUAS antes dos produtos
      const missingCategories = SEED_CATEGORIES.filter((cat) => !existingCategoryIds.has(cat.id));
      if (missingCategories.length > 0) {
        const categoriesBatch = writeBatch(db);
        for (const cat of missingCategories) {
          categoriesBatch.set(doc(db, 'categories', cat.id), {
            name: cat.name,
            slug: cat.slug,
            order: cat.order,
            active: cat.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await categoriesBatch.commit();
      }

      // Passo 2: popular produtos, cupons, entregadores e configurações iniciais se ausentes
      const restBatch = writeBatch(db);
      let hasRestWrites = false;

      if (existingProductsSnap.empty) {
        for (const prod of SEED_PRODUCTS) {
          if (existingProductIds.has(prod.id)) continue;
          restBatch.set(doc(db, 'products', prod.id), {
            name: prod.name,
            slug: prod.slug,
            categoryId: prod.categoryId,
            description: prod.description,
            imageUrl: prod.imageUrl,
            basePrice: prod.basePrice,
            active: prod.active,
            available: prod.available,
            featured: prod.featured,
            allowMultipleFlavors: prod.allowMultipleFlavors,
            maxFlavors: prod.maxFlavors,
            flavorPricingRule: prod.flavorPricingRule,
            sizes: prod.sizes,
            addons: prod.addons,
            removableIngredients: prod.removableIngredients,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          hasRestWrites = true;
        }
      }

      if (existingCouponsSnap.empty) {
        for (const coupon of SEED_COUPONS) {
          if (existingCouponIds.has(coupon.id)) continue;
          restBatch.set(doc(db, 'coupons', coupon.id), {
            code: coupon.code,
            discountType: coupon.discountType,
            value: coupon.value,
            minOrderValue: coupon.minOrderValue,
            maxUses: coupon.maxUses,
            usedCount: coupon.usedCount,
            active: coupon.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          hasRestWrites = true;
        }
      }

      if (existingDeliverersSnap.empty) {
        for (const deliv of SEED_DELIVERERS) {
          if (existingDelivererIds.has(deliv.id)) continue;
          restBatch.set(doc(db, 'deliverers', deliv.id), {
            name: deliv.name,
            phone: deliv.phone,
            vehicle: deliv.vehicle,
            active: deliv.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          hasRestWrites = true;
        }
      }

      if (!existingSettingsSnap.exists()) {
        restBatch.set(doc(db, 'storeSettings', 'public'), {
          ...toFirestoreSettingsPayload(businessConfig),
          updatedAt: serverTimestamp(),
        });
        hasRestWrites = true;
      }

      if (hasRestWrites) {
        await restBatch.commit();
        return true;
      }
      return missingCategories.length > 0;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seed/initial');
    }
  },
};
