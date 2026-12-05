import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { productsService } from '../../services/products/productsService';
import { storageService } from '../../services/storage/storageService';
import { createId, formatCurrency, slugify } from '../../utils/formatters';
import { productInputSchema } from '../../schemas/domain';
import type { Category, FlavorPricingRule, Product } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ConfirmationDialog, EmptyState } from '../../components/ui/Feedback';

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

  const [editing, setEditingState] = useState<{ product: Product; isNew: boolean } | null>(null);
  const [removableText, setRemovableText] = useState('');
  const setEditing = (
    next:
      | { product: Product; isNew: boolean }
      | null
      | ((
          prev: { product: Product; isNew: boolean } | null
        ) => { product: Product; isNew: boolean } | null)
  ) => {
    if (typeof next === 'function') {
      setEditingState(next);
      return;
    }
    setEditingState(next);
    if (next) {
      setRemovableText(next.product.removableIngredients.join(', '));
    } else {
      setRemovableText('');
    }
  };
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showCategoriesManager, setShowCategoriesManager] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, searchTerm, categoryFilter]);

  const handleSaveProduct = async () => {
    if (!editing) return;
    const p: Product = {
      ...editing.product,
      slug: editing.product.slug || slugify(editing.product.name),
      basePrice: editing.product.sizes[0]?.price ?? editing.product.basePrice,
      removableIngredients: removableText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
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

  const handleMoveCategory = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= categories.length) return;
    const ordered = [...categories];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    await productsService.reorderCategories(ordered);
  };

  const handleToggleCategory = async (cat: Category) => {
    await productsService.updateCategory({ ...cat, active: !cat.active });
  };

  const handleSaveCategoryRename = async (cat: Category) => {
    const name = editingCategoryName.trim();
    if (name.length < 2) return;
    await productsService.updateCategory({
      ...cat,
      name,
      slug: slugify(name),
    });
    setEditingCategoryId(null);
    showToast({ tone: 'success', title: 'Categoria atualizada' });
  };

  const canReorderProducts = !searchTerm.trim() && categoryFilter === 'all';

  const handleMoveProduct = async (idx: number, dir: -1 | 1) => {
    if (!canReorderProducts) return;
    const target = idx + dir;
    if (target < 0 || target >= products.length) return;
    const ordered = [...products];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    await productsService.reorderProducts(ordered);
  };

  const handleUploadProductImage = async (file: File) => {
    if (!editing) return;
    setUploadingImage(true);
    try {
      const url = await storageService.uploadAdminImage(file, 'products');
      setEditing((prev) =>
        prev ? { ...prev, product: { ...prev.product, imageUrl: url } } : null
      );
      showToast({ tone: 'success', title: 'Foto do produto enviada' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível enviar a foto',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const formatPriceRange = (prod: Product) => {
    if (!prod.sizes.length) return formatCurrency(prod.basePrice);
    const prices = prod.sizes.map((s) => s.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? formatCurrency(min) : `${formatCurrency(min)} – ${formatCurrency(max)}`;
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Cardápio e Produtos
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Gerencie sabores, combos, bebidas, tamanhos e disponibilidade de venda.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            loading={seedingDemo}
            onClick={() => void handleApplyDemoCatalog()}
          >
            <Sparkles className="w-4 h-4" />
            Completar catálogo demo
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

      {/* Filtros + Categorias */}
      <Card padding="sm" className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar produto por nome ou descrição..."
              aria-label="Buscar produto"
              className="w-full min-h-10 pl-10 pr-3.5 py-2 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
            />
          </div>
          <div className="w-full sm:w-56 shrink-0">
            <Select
              aria-label="Filtrar por categoria"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: 'all', label: 'Todas as categorias' },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[#E7E5E4] dark:border-stone-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
              <span className="font-semibold text-[#292524] dark:text-stone-200">
                Categorias ({categories.length})
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowCategoriesManager((v) => !v)}
              >
                {showCategoriesManager ? 'Ocultar ordem' : 'Organizar categorias'}
              </Button>
            </div>
            <form onSubmit={(e) => void handleCreateCategory(e)} className="flex gap-2">
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nova categoria..."
                aria-label="Nome da nova categoria"
                className="min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
              />
              <Button type="submit" size="sm" variant="outline">
                Adicionar
              </Button>
            </form>
          </div>

          {showCategoriesManager && (
            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA]/60 dark:bg-stone-950/40">
              {categories.map((cat, idx) => (
                <div
                  key={cat.id}
                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  {editingCategoryId === cat.id ? (
                    <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                      <input
                        value={editingCategoryName}
                        onChange={(e) => setEditingCategoryName(e.target.value)}
                        className="flex-1 min-h-8 rounded-md border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 text-xs"
                      />
                      <Button size="sm" onClick={() => void handleSaveCategoryRename(cat)}>
                        Salvar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingCategoryId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[#78716C]">{idx + 1}.</span>
                      <span className="font-medium text-[#292524] dark:text-stone-100">
                        {cat.name}
                      </span>
                      <Badge tone={cat.active ? 'success' : 'neutral'}>
                        {cat.active ? 'Visível' : 'Oculta'}
                      </Badge>
                    </div>
                  )}

                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingCategoryId(cat.id);
                        setEditingCategoryName(cat.name);
                      }}
                    >
                      Renomear
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleToggleCategory(cat)}
                    >
                      {cat.active ? 'Ocultar' : 'Exibir'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() => void handleMoveCategory(idx, -1)}
                      aria-label={`Subir ${cat.name}`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === categories.length - 1}
                      onClick={() => void handleMoveCategory(idx, 1)}
                      aria-label={`Descer ${cat.name}`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Listagem */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          title="Nenhum produto encontrado"
          description="Ajuste o filtro de busca ou cadastre um novo produto no cardápio."
          actionLabel="Novo produto"
          onAction={() =>
            setEditing({
              product: emptyProduct(categories[0]?.id ?? 'cat-tradicionais'),
              isNew: true,
            })
          }
        />
      ) : (
        <>
          {/* Tabela Desktop */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/70 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Produto</th>
                  <th className="py-3 px-4 font-medium">Categoria</th>
                  <th className="py-3 px-4 font-medium text-right">Preço</th>
                  <th className="py-3 px-4 font-medium">Disponibilidade</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {filteredProducts.map((prod, idx) => (
                  <tr
                    key={prod.id}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg bg-[#F3F4F6] dark:bg-stone-800 object-cover shrink-0 border border-[#E7E5E4] dark:border-stone-700"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#292524] dark:text-stone-100 truncate max-w-[260px]">
                            {prod.name}
                          </p>
                          <p className="text-xs text-[#78716C] truncate max-w-[300px]">
                            {prod.description}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#78716C] dark:text-stone-300">
                      {categoryNameMap.get(prod.categoryId) ?? 'Sem categoria'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#292524] dark:text-stone-100 whitespace-nowrap">
                      {formatPriceRange(prod)}
                    </td>
                    <td className="py-3 px-4">
                      <Badge tone={prod.available ? 'success' : 'warning'}>
                        {prod.available ? 'Disponível' : 'Pausado'}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {canReorderProducts && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => void handleMoveProduct(idx, -1)}
                              aria-label={`Mover ${prod.name} para cima`}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === filteredProducts.length - 1}
                              onClick={() => void handleMoveProduct(idx, 1)}
                              aria-label={`Mover ${prod.name} para baixo`}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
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
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDuplicate(prod)}
                          aria-label={`Duplicar ${prod.name}`}
                        >
                          <Copy className="w-3.5 h-3.5 text-[#78716C]" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeletingProduct(prod)}
                          aria-label={`Excluir ${prod.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Lista Mobile agrupada */}
          <Card
            padding="none"
            className="md:hidden divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden"
          >
            {filteredProducts.map((prod) => (
              <div key={prod.id} className="p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <img
                    src={prod.imageUrl}
                    alt={prod.name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-lg bg-[#F3F4F6] dark:bg-stone-800 object-cover shrink-0 border border-[#E7E5E4] dark:border-stone-700"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm text-[#292524] dark:text-stone-100 truncate">
                        {prod.name}
                      </p>
                      <Badge tone={prod.available ? 'success' : 'warning'}>
                        {prod.available ? 'Disponível' : 'Pausado'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#78716C]">
                      {categoryNameMap.get(prod.categoryId) ?? 'Sem categoria'} ·{' '}
                      <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-200">
                        {formatPriceRange(prod)}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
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
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDuplicate(prod)}
                    aria-label={`Duplicar ${prod.name}`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeletingProduct(prod)}
                    aria-label={`Excluir ${prod.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        </>
      )}

      {/* Modal de edição/criação organizado nas seções A–G */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.isNew ? 'Novo Produto' : `Editar: ${editing?.product.name ?? ''}`}
        subtitle="Preencha as seções abaixo para publicar no cardápio"
        maxWidthClass="max-w-3xl"
      >
        {editing && (
          <div className="flex flex-col">
            <div className="p-5 sm:p-6 space-y-6">
              {/* A. Informações básicas & C. Categoria */}
              <section className="space-y-4">
                <h3 className="text-xs font-semibold text-[#78716C] pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  A. Informações básicas e C. Categoria
                </h3>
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
                    placeholder="Ex: Pizza Calabresa Artesanal"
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
              </section>

              {/* B. Imagem e apresentação */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  <h3 className="text-xs font-semibold text-[#78716C]">
                    B. Imagem e apresentação
                  </h3>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadProductImage(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Enviar foto
                    </Button>
                    {editing.product.imageUrl !== '/images/pizza.png' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            product: { ...editing.product, imageUrl: '/images/pizza.png' },
                          })
                        }
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Padrão
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-start gap-4">
                  <img
                    src={editing.product.imageUrl || '/images/pizza.png'}
                    alt={editing.product.name || 'Prévia do produto'}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-xl object-cover border border-[#E7E5E4] dark:border-stone-700 bg-[#F3F4F6] shrink-0"
                  />
                  <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="URL da imagem (/images/... ou https://)"
                      value={editing.product.imageUrl}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          product: { ...editing.product, imageUrl: e.target.value },
                        })
                      }
                    />
                    <Select
                      label="Galeria pré-definida"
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
                </div>
              </section>

              {/* D. Tamanhos e preços */}
              <section className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  <h3 className="text-xs font-semibold text-[#78716C]">
                    D. Tamanhos e preços (R$)
                  </h3>
                  {editing.product.sizes.length < 6 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          product: {
                            ...editing.product,
                            sizes: [
                              ...editing.product.sizes,
                              {
                                id: createId('sz'),
                                label: 'Novo tamanho',
                                weight: '',
                                price: 49.9,
                              },
                            ],
                          },
                        })
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar tamanho
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {editing.product.sizes.map((size, idx) => (
                    <div
                      key={size.id}
                      className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 p-3 space-y-2.5 bg-[#F7F8FA] dark:bg-stone-950/50"
                    >
                      <Input
                        label="Nome do tamanho"
                        value={size.label}
                        onChange={(e) => {
                          const nextSizes = [...editing.product.sizes];
                          nextSizes[idx] = { ...size, label: e.target.value };
                          setEditing({
                            ...editing,
                            product: { ...editing.product, sizes: nextSizes },
                          });
                        }}
                      />
                      <Input
                        label="Detalhe (ex: 8 fatias)"
                        value={size.weight ?? ''}
                        onChange={(e) => {
                          const nextSizes = [...editing.product.sizes];
                          nextSizes[idx] = { ...size, weight: e.target.value };
                          setEditing({
                            ...editing,
                            product: { ...editing.product, sizes: nextSizes },
                          });
                        }}
                      />
                      <Input
                        label="Preço (R$)"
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
                    </div>
                  ))}
                </div>
              </section>

              {/* Adicionais e bordas */}
              <section className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  <h3 className="text-xs font-semibold text-[#78716C]">
                    Adicionais e bordas ({editing.product.addons.length})
                  </h3>
                  {editing.product.addons.length < 30 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          product: {
                            ...editing.product,
                            addons: [
                              ...editing.product.addons,
                              {
                                id: createId('addon'),
                                name: 'Novo adicional',
                                price: 6.0,
                                maxQty: 1,
                              },
                            ],
                          },
                        })
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar extra
                    </Button>
                  )}
                </div>

                {editing.product.addons.length === 0 ? (
                  <p className="text-xs text-[#78716C]">
                    Nenhum adicional cadastrado para este item.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {editing.product.addons.map((addon, idx) => (
                      <div
                        key={addon.id}
                        className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 p-3 grid grid-cols-1 sm:grid-cols-[1fr_110px_100px_auto] gap-2.5 items-end bg-[#F7F8FA] dark:bg-stone-950/50"
                      >
                        <Input
                          label="Nome do adicional"
                          value={addon.name}
                          onChange={(e) => {
                            const nextAddons = [...editing.product.addons];
                            nextAddons[idx] = { ...addon, name: e.target.value };
                            setEditing({
                              ...editing,
                              product: { ...editing.product, addons: nextAddons },
                            });
                          }}
                        />
                        <Input
                          label="Preço (R$)"
                          type="number"
                          step="0.5"
                          min={0}
                          value={addon.price}
                          onChange={(e) => {
                            const nextAddons = [...editing.product.addons];
                            nextAddons[idx] = { ...addon, price: Number(e.target.value) };
                            setEditing({
                              ...editing,
                              product: { ...editing.product, addons: nextAddons },
                            });
                          }}
                        />
                        <Input
                          label="Máx. unid."
                          type="number"
                          min={1}
                          max={10}
                          value={addon.maxQty}
                          onChange={(e) => {
                            const nextAddons = [...editing.product.addons];
                            nextAddons[idx] = {
                              ...addon,
                              maxQty: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                            };
                            setEditing({
                              ...editing,
                              product: { ...editing.product, addons: nextAddons },
                            });
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                addons: editing.product.addons.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          aria-label={`Remover adicional ${addon.name}`}
                        >
                          <Trash2 className="w-4 h-4 text-[#DC2626]" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* E. Ingredientes e descrição */}
              <section className="space-y-4">
                <h3 className="text-xs font-semibold text-[#78716C] pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  E. Ingredientes e descrição
                </h3>
                <Textarea
                  label="Descrição do item"
                  rows={2}
                  value={editing.product.description}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      product: { ...editing.product, description: e.target.value },
                    })
                  }
                />
                <Input
                  label="Ingredientes que o cliente pode remover (separados por vírgula)"
                  value={removableText}
                  onChange={(e) => setRemovableText(e.target.value)}
                  placeholder="Ex: Cebola roxa, Orégano, Azeitona"
                />
              </section>

              {/* F. Disponibilidade & G. Personalizações */}
              <section className="space-y-4">
                <h3 className="text-xs font-semibold text-[#78716C] pb-2 border-b border-[#E7E5E4] dark:border-stone-800">
                  F. Disponibilidade e G. Personalizações
                </h3>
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
                  <Input
                    label="Máximo de sabores permitidos"
                    type="number"
                    min={1}
                    max={4}
                    value={editing.product.maxFlavors}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          maxFlavors: Math.max(1, Math.min(4, Number(e.target.value) || 1)),
                        },
                      })
                    }
                  />
                </div>

                <div className="flex flex-wrap gap-6 pt-1 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-[#F97316]"
                      checked={editing.product.available}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          product: { ...editing.product, available: e.target.checked },
                        })
                      }
                    />
                    Disponível para pedidos
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-[#F97316]"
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
                      className="w-4 h-4 accent-[#F97316]"
                      checked={editing.product.featured}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          product: { ...editing.product, featured: e.target.checked },
                        })
                      }
                    />
                    Produto em destaque
                  </label>
                </div>
              </section>
            </div>

            {/* Rodapé fixo do modal */}
            <div className="sticky bottom-0 px-5 sm:px-6 py-4 bg-white dark:bg-stone-900 border-t border-[#E7E5E4] dark:border-stone-800 flex items-center justify-end gap-2.5">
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
