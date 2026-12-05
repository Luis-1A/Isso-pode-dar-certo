import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  BookOpen,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import {
  buildLowStockAlerts,
  inventoryService,
} from '../../services/inventory/inventoryService';
import type {
  Ingredient,
  IngredientUnit,
  Product,
  ProductRecipe,
  ProductRecipeItem,
  StockMovement,
  StockMovementType,
} from '../../types/domain';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, Tabs } from '../../components/ui/Feedback';

type InventoryTab = 'ingredients' | 'recipes' | 'history';

const UNITS: Array<{ value: IngredientUnit; label: string }> = [
  { value: 'g', label: 'Gramas (g)' },
  { value: 'kg', label: 'Quilos (kg)' },
  { value: 'ml', label: 'Mililitros (ml)' },
  { value: 'l', label: 'Litros (l)' },
  { value: 'un', label: 'Unidades (un)' },
];

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  entry: 'Entrada / Compra',
  manual_exit: 'Saída manual',
  adjustment: 'Ajuste de balanço',
  loss: 'Perda',
  waste: 'Desperdício',
  order_deduction: 'Baixa de pedido',
  order_reversal: 'Estorno de pedido',
};

export function AdminInventoryPage() {
  const { user, hasPermission } = useAuth();
  const { products } = useStore();
  const { showToast } = useToast();

  const [tab, setTab] = useState<InventoryTab>('ingredients');
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [recipes, setRecipes] = useState<ProductRecipe[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [search, setSearch] = useState('');

  const [editingIng, setEditingIng] = useState<Partial<Ingredient> | null>(null);
  const [movTarget, setMovTarget] = useState<Ingredient | null>(null);
  const [movType, setMovType] = useState<Exclude<StockMovementType, 'order_deduction' | 'order_reversal'>>('entry');
  const [movQty, setMovQty] = useState('0');
  const [movReason, setMovReason] = useState('');

  const [editingRecipeProduct, setEditingRecipeProduct] = useState<Product | null>(null);
  const [recipeDraftItems, setRecipeDraftItems] = useState<ProductRecipeItem[]>([]);
  const [saving, setSaving] = useState(false);

  const canManageCatalog = hasPermission('products') || hasPermission('settings');

  useEffect(() => {
    const unsubIngs = inventoryService.subscribeIngredients(setIngredients);
    const unsubRecs = inventoryService.subscribeRecipes(setRecipes);
    const unsubMovs = inventoryService.subscribeMovements(setMovements);
    return () => {
      unsubIngs();
      unsubRecs();
      unsubMovs();
    };
  }, []);

  const lowStockAlerts = useMemo(
    () => buildLowStockAlerts(ingredients, recipes, products),
    [ingredients, recipes, products]
  );

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((i) =>
      !q ? true : `${i.name} ${i.category} ${i.supplier}`.toLowerCase().includes(q)
    );
  }, [ingredients, search]);

  const recipesByProductId = useMemo(
    () => new Map(recipes.map((r) => [r.productId, r])),
    [recipes]
  );

  const openNewIngredient = () => {
    setEditingIng({
      name: '',
      category: 'Queijos e Frios',
      unit: 'g',
      quantityAvailable: 0,
      minStock: 500,
      unitCost: 0,
      supplier: '',
      status: 'active',
    });
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIng?.name?.trim()) return;
    setSaving(true);
    try {
      await inventoryService.saveIngredient({
        ...(editingIng.id ? { id: editingIng.id } : {}),
        name: editingIng.name,
        category: editingIng.category || 'Insumos',
        unit: editingIng.unit || 'g',
        quantityAvailable: Number(editingIng.quantityAvailable || 0),
        minStock: Number(editingIng.minStock || 0),
        unitCost: Number(editingIng.unitCost || 0),
        supplier: editingIng.supplier || '',
        status: editingIng.status === 'inactive' ? 'inactive' : 'active',
      });
      showToast({ tone: 'success', title: 'Ingrediente salvo no estoque' });
      setEditingIng(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar ingrediente',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !movTarget) return;
    setSaving(true);
    try {
      await inventoryService.registerManualMovement({
        ingredientId: movTarget.id,
        type: movType,
        quantity: Number(movQty),
        reason: movReason,
        actorUid: user.uid,
        actorEmail: user.email ?? undefined,
      });
      showToast({ tone: 'success', title: 'Movimentação registrada' });
      setMovTarget(null);
      setMovReason('');
      setMovQty('0');
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro na movimentação',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const openRecipeEditor = (product: Product) => {
    const current = recipesByProductId.get(product.id);
    setEditingRecipeProduct(product);
    setRecipeDraftItems(current ? [...current.items] : []);
  };

  const addRecipeLine = () => {
    const firstIng = ingredients[0];
    if (!firstIng) return;
    setRecipeDraftItems((prev) => [
      ...prev,
      {
        ingredientId: firstIng.id,
        ingredientName: firstIng.name,
        quantityPerUnit: 100,
        unit: firstIng.unit,
      },
    ]);
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecipeProduct) return;
    setSaving(true);
    try {
      await inventoryService.saveProductRecipe({
        productId: editingRecipeProduct.id,
        productName: editingRecipeProduct.name,
        items: recipeDraftItems,
      });
      showToast({ tone: 'success', title: `Ficha técnica de ${editingRecipeProduct.name} salva` });
      setEditingRecipeProduct(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar receita',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Controle de Estoque
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Ingredientes, fichas técnicas de consumo e histórico completo de entradas e baixas.
          </p>
        </div>

        {canManageCatalog && (
          <Button onClick={openNewIngredient}>
            <Plus className="w-4 h-4" />
            Novo ingrediente
          </Button>
        )}
      </div>

      {lowStockAlerts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#292524] dark:text-stone-100">
                {lowStockAlerts.length} insumo(s) em atenção ou esgotado(s)
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {lowStockAlerts.slice(0, 5).map((alert) => (
                  <span
                    key={alert.ingredient.id}
                    className="px-2 py-1 rounded-md bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800"
                  >
                    <strong>{alert.ingredient.name}</strong>: {alert.ingredient.quantityAvailable}{' '}
                    {alert.ingredient.unit}
                    {alert.impactedProductNames.length > 0 &&
                      ` (afeta ${alert.impactedProductNames.slice(0, 2).join(', ')})`}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs
          items={[
            { id: 'ingredients', label: 'Ingredientes', count: ingredients.length },
            { id: 'recipes', label: 'Fichas Técnicas', count: recipes.length },
            { id: 'history', label: 'Movimentações', count: movements.length },
          ]}
          activeId={tab}
          onChange={(id) => setTab(id as InventoryTab)}
        />

        {tab === 'ingredients' && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar ingrediente ou fornecedor..."
            className="sm:w-64 min-h-9 px-3 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-sm"
          />
        )}
      </div>

      {tab === 'ingredients' && (
        filteredIngredients.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="Nenhum ingrediente cadastrado"
            description="Cadastre farinha, queijos, molhos, embalagens e bebidas para ativar a baixa automática."
          />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Ingrediente</th>
                  <th className="py-3 px-4 font-medium">Disponível</th>
                  <th className="py-3 px-4 font-medium">Mínimo</th>
                  <th className="py-3 px-4 font-medium">Custo unit.</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {filteredIngredients.map((ing) => {
                  const isZero = ing.quantityAvailable <= 0;
                  const isLow = ing.quantityAvailable <= ing.minStock;
                  return (
                    <tr key={ing.id} className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/30">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#292524] dark:text-stone-100">{ing.name}</p>
                        <p className="text-xs text-[#78716C]">
                          {ing.category}
                          {ing.supplier ? ` · ${ing.supplier}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-semibold">
                        {ing.quantityAvailable} {ing.unit}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-[#78716C]">
                        {ing.minStock} {ing.unit}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs">
                        {formatCurrency(ing.unitCost)}/{ing.unit}
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone={isZero ? 'danger' : isLow ? 'warning' : 'success'}>
                          {isZero ? 'Esgotado' : isLow ? 'Baixo' : 'Normal'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setMovTarget(ing);
                            setMovType('entry');
                            setMovQty('0');
                            setMovReason('');
                          }}
                        >
                          <ArrowDownUp className="w-3.5 h-3.5" />
                          Movimentar
                        </Button>
                        {canManageCatalog && (
                          <Button size="sm" variant="ghost" onClick={() => setEditingIng(ing)}>
                            Editar
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )
      )}

      {tab === 'recipes' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          {products
            .filter((p) => p.active)
            .map((product) => {
              const rec = recipesByProductId.get(product.id);
              return (
                <div
                  key={product.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {product.name}
                    </p>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      {rec && rec.items.length > 0
                        ? rec.items
                            .map((it) => `${it.ingredientName} (${it.quantityPerUnit}${it.unit})`)
                            .join(', ')
                        : 'Nenhuma ficha técnica vinculada ainda.'}
                    </p>
                  </div>
                  {canManageCatalog && (
                    <Button size="sm" variant="outline" onClick={() => openRecipeEditor(product)}>
                      <BookOpen className="w-3.5 h-3.5" />
                      Configurar receita
                    </Button>
                  )}
                </div>
              );
            })}
        </Card>
      )}

      {tab === 'history' && (
        movements.length === 0 ? (
          <EmptyState
            title="Sem movimentações registradas"
            description="Entradas, ajustes manuais e baixas automáticas por pedido aparecerão aqui."
          />
        ) : (
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {movements.map((m) => (
              <div key={m.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {m.ingredientName}
                    </span>
                    <Badge tone={m.quantityDelta >= 0 ? 'success' : 'warning'}>
                      {MOVEMENT_TYPE_LABELS[m.type]}
                    </Badge>
                  </div>
                  <p className="text-[#78716C] mt-0.5">{m.reason}</p>
                </div>
                <div className="text-right font-mono-tabular shrink-0">
                  <p className={m.quantityDelta >= 0 ? 'font-bold text-[#15803D]' : 'font-bold text-[#DC2626]'}>
                    {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta} {m.unit}
                  </p>
                  <p className="text-[#78716C]">{formatDateTime(m.createdAt)}</p>
                </div>
              </div>
            ))}
          </Card>
        )
      )}

      {/* Modal Criar/Editar Ingrediente */}
      <Modal
        open={Boolean(editingIng)}
        onClose={() => setEditingIng(null)}
        title={editingIng?.id ? 'Editar ingrediente' : 'Novo ingrediente'}
        maxWidthClass="max-w-lg"
      >
        {editingIng && (
          <form onSubmit={(e) => void handleSaveIngredient(e)} className="p-6 space-y-4">
            <Input
              label="Nome do insumo"
              required
              value={editingIng.name ?? ''}
              onChange={(e) => setEditingIng({ ...editingIng, name: e.target.value })}
              placeholder="Ex.: Queijo Mussarela"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Categoria"
                value={editingIng.category ?? ''}
                onChange={(e) => setEditingIng({ ...editingIng, category: e.target.value })}
                placeholder="Ex.: Laticínios"
              />
              <Select
                label="Unidade de medida"
                value={editingIng.unit ?? 'g'}
                onChange={(e) =>
                  setEditingIng({ ...editingIng, unit: e.target.value as IngredientUnit })
                }
                options={UNITS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Saldo inicial/atual"
                type="number"
                step="0.01"
                value={String(editingIng.quantityAvailable ?? 0)}
                onChange={(e) =>
                  setEditingIng({ ...editingIng, quantityAvailable: Number(e.target.value) })
                }
              />
              <Input
                label="Estoque mínimo"
                type="number"
                step="0.01"
                value={String(editingIng.minStock ?? 0)}
                onChange={(e) =>
                  setEditingIng({ ...editingIng, minStock: Number(e.target.value) })
                }
              />
              <Input
                label="Custo unitário (R$)"
                type="number"
                step="0.001"
                value={String(editingIng.unitCost ?? 0)}
                onChange={(e) =>
                  setEditingIng({ ...editingIng, unitCost: Number(e.target.value) })
                }
              />
            </div>
            <Input
              label="Fornecedor"
              value={editingIng.supplier ?? ''}
              onChange={(e) => setEditingIng({ ...editingIng, supplier: e.target.value })}
              placeholder="Nome do distribuidor"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingIng(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Movimentação Manual */}
      <Modal
        open={Boolean(movTarget)}
        onClose={() => setMovTarget(null)}
        title={movTarget ? `Movimentar: ${movTarget.name}` : 'Movimentação'}
        maxWidthClass="max-w-md"
      >
        {movTarget && (
          <form onSubmit={(e) => void handleMovementSubmit(e)} className="p-6 space-y-4">
            <Select
              label="Tipo de movimentação"
              value={movType}
              onChange={(e) =>
                setMovType(
                  e.target.value as Exclude<StockMovementType, 'order_deduction' | 'order_reversal'>
                )
              }
              options={[
                { value: 'entry', label: 'Entrada / Compra (+)' },
                { value: 'manual_exit', label: 'Saída manual (-)' },
                { value: 'loss', label: 'Perda (-)' },
                { value: 'waste', label: 'Desperdício (-)' },
                { value: 'adjustment', label: 'Ajuste para saldo exato (=)' },
              ]}
            />
            <Input
              label={`Quantidade (${movTarget.unit})`}
              type="number"
              step="0.01"
              required
              value={movQty}
              onChange={(e) => setMovQty(e.target.value)}
            />
            <Input
              label="Motivo / Nota fiscal"
              required
              value={movReason}
              onChange={(e) => setMovReason(e.target.value)}
              placeholder="Ex.: Reposição semanal fornecedor"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setMovTarget(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Confirmar
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Ficha Técnica */}
      <Modal
        open={Boolean(editingRecipeProduct)}
        onClose={() => setEditingRecipeProduct(null)}
        title={editingRecipeProduct ? `Ficha técnica: ${editingRecipeProduct.name}` : 'Receita'}
        maxWidthClass="max-w-xl"
      >
        {editingRecipeProduct && (
          <form onSubmit={(e) => void handleSaveRecipe(e)} className="p-6 space-y-4">
            {ingredients.length === 0 ? (
              <p className="text-sm text-[#78716C]">
                Cadastre ao menos um ingrediente primeiro para montar a ficha técnica.
              </p>
            ) : (
              <>
                <div className="space-y-2.5">
                  {recipeDraftItems.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-6">
                        <Select
                          label={idx === 0 ? 'Ingrediente' : undefined}
                          value={item.ingredientId}
                          onChange={(e) => {
                            const chosen = ingredients.find((i) => i.id === e.target.value);
                            if (!chosen) return;
                            setRecipeDraftItems((prev) =>
                              prev.map((row, rIdx) =>
                                rIdx === idx
                                  ? {
                                      ...row,
                                      ingredientId: chosen.id,
                                      ingredientName: chosen.name,
                                      unit: chosen.unit,
                                    }
                                  : row
                              )
                            );
                          }}
                          options={ingredients.map((i) => ({
                            value: i.id,
                            label: `${i.name} (${i.unit})`,
                          }))}
                        />
                      </div>
                      <div className="col-span-4">
                        <Input
                          label={idx === 0 ? `Qtd (${item.unit})` : undefined}
                          type="number"
                          step="0.01"
                          value={String(item.quantityPerUnit)}
                          onChange={(e) =>
                            setRecipeDraftItems((prev) =>
                              prev.map((row, rIdx) =>
                                rIdx === idx
                                  ? { ...row, quantityPerUnit: Number(e.target.value) }
                                  : row
                              )
                            )
                          }
                        />
                      </div>
                      <div className="col-span-2 flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setRecipeDraftItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                          }
                        >
                          <Trash2 className="w-4 h-4 text-[#DC2626]" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <Button type="button" size="sm" variant="outline" onClick={addRecipeLine}>
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar ingrediente
                </Button>
              </>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingRecipeProduct(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar ficha técnica
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
