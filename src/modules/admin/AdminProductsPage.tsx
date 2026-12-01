import React, { useState } from 'react';
import { Copy, Edit2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { productsService } from '../../services/products/productsService';
import { createId, formatCurrency, slugify } from '../../utils/formatters';
import { productInputSchema } from '../../schemas/domain';
import type { FlavorPricingRule, Product } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ConfirmationDialog } from '../../components/ui/Feedback';

const PRESET_IMAGES = [
  { label: 'Mussarela / Tradicional', url: '/images/pizza.png' },
  { label: 'Calabresa', url: '/images/pizza2.png' },
  { label: 'Quatro Queijos', url: '/images/pizza3.png' },
  { label: 'Americana', url: '/images/pizza4.png' },
  { label: 'Pizza Doce Sorvete', url: '/images/pizza5.png' },
  { label: 'Moda da Casa', url: '/images/pizza6.png' },
  { label: 'Chocolate Belga', url: '/images/pizza7.png' },
  { label: 'Combo PIZZA SUAS', url: '/images/pizza-suas-combo.jpg' },
  { label: 'Bebidas Artesanais', url: '/images/pizza-suas-bebidas.jpg' },
  { label: 'Acompanhamentos', url: '/images/pizza-suas-acompanhamento.jpg' },
];

function emptyProduct(defaultCategoryId: string): Product {
  return {
    id: createId('prod'),
    name: '',
    slug: '',
    categoryId: defaultCategoryId,
    description: '',
    imageUrl: '/images/pizza.png',
    basePrice: 44.9,
    active: true,
    available: true,
    featured: false,
    allowMultipleFlavors: true,
    maxFlavors: 2,
    flavorPricingRule: 'highest',
    sizes: [
      { id: 'p', label: 'Pequena', weight: '4 fatias', price: 32.9 },
      { id: 'm', label: 'Média', weight: '6 fatias', price: 44.9 },
      { id: 'g', label: 'Grande', weight: '8 fatias', price: 56.9 },
    ],
    addons: [{ id: 'borda-catupiry', name: 'Borda Catupiry', price: 9.0, maxQty: 1 }],
    removableIngredients: ['Orégano'],
  };
}

export function AdminProductsPage() {
  const { categories, products } = useStore();
  const { showToast } = useToast();

  const [editing, setEditing] = useState<{ product: Product; isNew: boolean } | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const handleSaveProduct = async () => {
    if (!editing) return;
    const p = {
      ...editing.product,
      slug: editing.product.slug || slugify(editing.product.name),
      basePrice: editing.product.sizes[0]?.price ?? editing.product.basePrice,
    };

    const parsed = productInputSchema.safeParse(p);
    if (!parsed.success) {
      showToast({
        tone: 'error',
        title: 'Dados do produto inválidos',
        description: parsed.error.issues[0]?.message,
      });
      return;
    }

    setSaving(true);
    try {
      await productsService.saveProduct(p, editing.isNew);
      showToast({ tone: 'success', title: `Produto "${p.name}" salvo` });
      setEditing(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar produto',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApplyDemoCatalog = async () => {
    setSeedingDemo(true);
    try {
      const res = await productsService.applyPizzaSuasDemoCatalog();
      showToast({
        tone: 'success',
        title: 'Catálogo demonstrativo PIZZA SUAS aplicado',
        description: `${res.categoriesAdded} categorias e ${res.productsAdded} itens adicionados.`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao aplicar catálogo demonstrativo',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleDuplicate = async (prod: Product) => {
    const copy: Product = {
      ...prod,
      id: createId('prod'),
      name: `${prod.name} (Cópia)`,
      slug: slugify(`${prod.name}-copia-${Date.now().toString().slice(-4)}`),
    };
    await productsService.saveProduct(copy, true);
    showToast({ tone: 'success', title: 'Produto duplicado' });
  };

  const handleToggleAvailability = async (prod: Product) => {
    await productsService.saveProduct({ ...prod, available: !prod.available }, false);
    showToast({
      tone: 'info',
      title: `${prod.name}: ${!prod.available ? 'disponível' : 'pausado'}`,
    });
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (name.length < 2) return;
    await productsService.createCategory({
      id: createId('cat'),
      name,
      slug: slugify(name),
      order: categories.length + 1,
      active: true,
    });
    setNewCatName('');
    showToast({ tone: 'success', title: `Categoria "${name}" criada` });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Produtos e Categorias</h1>
          <p className="text-sm text-zinc-500">
            Cadastre sabores, combos, bebidas, acompanhamentos, tamanhos e disponibilidade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            loading={seedingDemo}
            onClick={() => void handleApplyDemoCatalog()}
          >
            <Sparkles className="w-4 h-4" />
            Completar catálogo demo PIZZA SUAS
          </Button>
          <Button
            onClick={() =>
              setEditing({
                product: emptyProduct(categories[0]?.id ?? 'cat-tradicionais'),
                isNew: true,
              })
            }
          >
            <Plus className="w-4 h-4" />
            Novo produto
          </Button>
        </div>
      </div>

      {/* Categorias rápidas */}
      <Card padding="sm" className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-zinc-500">Categorias:</span>
          {categories.map((c) => (
            <Badge key={c.id} tone="neutral">
              {c.name}
            </Badge>
          ))}
        </div>
        <form onSubmit={(e) => void handleCreateCategory(e)} className="flex gap-2">
          <input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Nova categoria..."
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs"
          />
          <Button type="submit" size="sm" variant="outline">
            Adicionar
          </Button>
        </form>
      </Card>

      {/* Lista de produtos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {products.map((prod) => (
          <Card key={prod.id} padding="sm" className="flex items-start gap-4">
            <img
              src={prod.imageUrl}
              alt={prod.name}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-lg bg-[#FFF7ED] dark:bg-zinc-800 object-cover shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-sm truncate">{prod.name}</p>
                <Badge tone={prod.available ? 'success' : 'warning'}>
                  {prod.available ? 'Disponível' : 'Pausado'}
                </Badge>
              </div>
              <p className="text-xs text-zinc-500 line-clamp-1">{prod.description}</p>
              <p className="text-xs font-mono-tabular text-zinc-700 dark:text-zinc-300">
                {prod.sizes.map((s) => `${s.label}: ${formatCurrency(s.price)}`).join(' · ')}
              </p>
              <div className="pt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditing({ product: prod, isNew: false })}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Editar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleToggleAvailability(prod)}
                >
                  {prod.available ? 'Pausar' : 'Ativar'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void handleDuplicate(prod)}>
                  <Copy className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDeletingProduct(prod)}
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal de edição/criação */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.isNew ? 'Novo Produto' : `Editar ${editing?.product.name}`}
      >
        {editing && (
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome do produto"
                value={editing.product.name}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    product: {
                      ...editing.product,
                      name: e.target.value,
                      slug: slugify(e.target.value),
                    },
                  })
                }
              />
              <Select
                label="Categoria"
                value={editing.product.categoryId}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    product: { ...editing.product, categoryId: e.target.value },
                  })
                }
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="URL da imagem"
                value={editing.product.imageUrl}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    product: { ...editing.product, imageUrl: e.target.value },
                  })
                }
              />
              <Select
                label="Ou escolher foto da galeria"
                value={
                  PRESET_IMAGES.some((i) => i.url === editing.product.imageUrl)
                    ? editing.product.imageUrl
                    : ''
                }
                onChange={(e) => {
                  if (!e.target.value) return;
                  setEditing({
                    ...editing,
                    product: { ...editing.product, imageUrl: e.target.value },
                  });
                }}
                options={[
                  { value: '', label: 'Personalizada (URL manual)' },
                  ...PRESET_IMAGES.map((i) => ({ value: i.url, label: i.label })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Descrição
              </label>
              <textarea
                rows={2}
                value={editing.product.description}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    product: { ...editing.product, description: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
              />
            </div>

            {/* Preços por tamanho */}
            <div className="space-y-2">
              <span className="text-xs font-semibold">Tamanhos / Opções e Preços (R$)</span>
              <div className="grid grid-cols-3 gap-2">
                {editing.product.sizes.map((size, idx) => (
                  <Input
                    key={size.id}
                    label={size.label}
                    type="number"
                    step="0.1"
                    value={size.price}
                    onChange={(e) => {
                      const nextSizes = [...editing.product.sizes];
                      nextSizes[idx] = { ...size, price: Number(e.target.value) };
                      setEditing({
                        ...editing,
                        product: { ...editing.product, sizes: nextSizes },
                      });
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Regra para múltiplos sabores"
                value={editing.product.flavorPricingRule}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    product: {
                      ...editing.product,
                      flavorPricingRule: e.target.value as FlavorPricingRule,
                    },
                  })
                }
                options={[
                  { value: 'highest', label: 'Cobrar pelo maior sabor' },
                  { value: 'average', label: 'Cobrar pela média dos sabores' },
                ]}
              />
              <div className="flex items-end gap-4 pb-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.product.allowMultipleFlavors}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          allowMultipleFlavors: e.target.checked,
                        },
                      })
                    }
                  />
                  Aceita múltiplos sabores
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.product.featured}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, featured: e.target.checked },
                      })
                    }
                  />
                  Destaque
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancelar
              </Button>
              <Button loading={saving} onClick={() => void handleSaveProduct()}>
                Salvar produto
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmationDialog
        open={Boolean(deletingProduct)}
        title="Excluir produto"
        description={`Deseja remover "${deletingProduct?.name}" permanentemente do cardápio?`}
        confirmLabel="Excluir"
        danger
        onCancel={() => setDeletingProduct(null)}
        onConfirm={async () => {
          if (!deletingProduct) return;
          await productsService.deleteProduct(deletingProduct.id);
          showToast({ tone: 'info', title: 'Produto removido' });
          setDeletingProduct(null);
        }}
      />
    </div>
  );
}
