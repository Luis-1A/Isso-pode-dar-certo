import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Minus, Plus, Star, Check, Pizza } from 'lucide-react';
import type { CartItem, Product, Review } from '../../types/domain';
import { useStore } from '../../app/providers/StoreProvider';
import { useCart } from '../../app/providers/CartProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { calculateCustomizedUnitPrice } from '../../utils/pricing';
import { formatCurrency } from '../../utils/formatters';
import { popSpringTransition } from '../../customization/animations/presets';
import { reviewsService } from '../../services/optional/optionalModulesService';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';

export function ProductCustomizationModal({
  product,
  editingItem = null,
  onClose,
}: {
  product: Product | null;
  editingItem?: CartItem | null;
  onClose: () => void;
}) {
  const { products, features, isModuleActive } = useStore();
  const { addItem, updateItemCustomization, openDrawer } = useCart();
  const { showToast } = useToast();

  const [sizeId, setSizeId] = useState('');
  const [flavorIds, setFlavorIds] = useState<string[]>([]);
  const [addonCounts, setAddonCounts] = useState<Record<string, number>>({});
  const [removedIngredients, setRemovedIngredients] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [imgError, setImgError] = useState(false);

  const reviewsEnabled = isModuleActive('reviews');
  const multiFlavorEnabled = Boolean(features.multiFlavor && product?.allowMultipleFlavors);

  useEffect(() => {
    if (!product) return;

    if (editingItem && editingItem.productId === product.id) {
      const hasValidSize = product.sizes.some((s) => s.id === editingItem.customization.sizeId);
      const fallbackSize = product.sizes[product.sizes.length - 1]?.id || product.sizes[0]?.id || 'm';
      setSizeId(hasValidSize ? editingItem.customization.sizeId : fallbackSize);
      setFlavorIds(
        editingItem.customization.flavorIds.length > 0
          ? editingItem.customization.flavorIds
          : [product.id]
      );
      const initialAddons: Record<string, number> = {};
      editingItem.customization.addons.forEach((a) => {
        initialAddons[a.id] = a.quantity;
      });
      setAddonCounts(initialAddons);
      setRemovedIngredients(editingItem.customization.removedIngredients ?? []);
      setNotes(editingItem.customization.notes ?? '');
      setQuantity(Math.max(1, editingItem.quantity));
    } else {
      const defaultSize = product.sizes[product.sizes.length - 1]?.id || product.sizes[0]?.id || 'm';
      setSizeId(defaultSize);
      setFlavorIds([product.id]);
      setAddonCounts({});
      setRemovedIngredients([]);
      setNotes('');
      setQuantity(1);
    }

    setImgError(false);

    if (reviewsEnabled) {
      const unsub = reviewsService.subscribeProductReviews(product.id, setReviews);
      return () => unsub();
    }
    setReviews([]);
    return undefined;
  }, [product, editingItem, reviewsEnabled]);

  const compatibleFlavors = useMemo(() => {
    if (!product) return [];
    const excludedCats = new Set(['cat-doces', 'cat-combos', 'cat-bebidas', 'cat-acompanhamentos']);
    return products.filter(
      (p) => p.active && p.available && p.allowMultipleFlavors && !excludedCats.has(p.categoryId)
    );
  }, [products, product]);

  const selectedFlavorProducts = useMemo(() => {
    if (!product) return [];
    return flavorIds
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p));
  }, [flavorIds, products, product]);

  const selectedAddons = useMemo(() => {
    if (!product) return [];
    return product.addons
      .map((a) => ({ id: a.id, name: a.name, price: a.price, quantity: addonCounts[a.id] ?? 0 }))
      .filter((a) => a.quantity > 0);
  }, [product, addonCounts]);

  const unitPrice = useMemo(() => {
    if (!product) return 0;
    return calculateCustomizedUnitPrice(product, sizeId, selectedFlavorProducts, selectedAddons);
  }, [product, sizeId, selectedFlavorProducts, selectedAddons]);

  if (!product) return null;

  const isFullBleed = /\.(jpe?g|webp)(\?.*)?$/i.test(product.imageUrl);
  const selectedSizeObj = product.sizes.find((s) => s.id === sizeId) ?? product.sizes[0];
  const canConfirm = Boolean(product.available && selectedSizeObj);

  const toggleFlavor = (fid: string) => {
    if (fid === product.id) return;
    setFlavorIds((prev) => {
      if (prev.includes(fid)) return prev.filter((id) => id !== fid);
      if (prev.length >= product.maxFlavors) {
        return [...prev.slice(0, product.maxFlavors - 1), fid];
      }
      return [...prev, fid];
    });
  };

  const toggleIngredient = (ing: string) => {
    setRemovedIngredients((prev) =>
      prev.includes(ing) ? prev.filter((i) => i !== ing) : [...prev, ing]
    );
  };

  const handleConfirm = () => {
    if (!selectedSizeObj || !product.available) return;
    const payload = {
      productId: product.id,
      productName: product.name,
      imageUrl: product.imageUrl,
      quantity,
      unitPrice,
      customization: {
        sizeId: selectedSizeObj.id,
        sizeLabel: selectedSizeObj.label,
        flavorIds,
        flavorNames: selectedFlavorProducts.map((f) => f.name),
        addons: selectedAddons,
        removedIngredients,
        notes: notes.trim(),
      },
    };

    if (editingItem) {
      updateItemCustomization(editingItem.itemKey, payload);
      showToast({
        tone: 'success',
        title: 'Item atualizado na sacola',
        description: `${quantity}x ${product.name} (${selectedSizeObj.label})`,
      });
      onClose();
      openDrawer();
      return;
    }

    addItem(payload);
    showToast({
      tone: 'success',
      title: 'Adicionado à sacola',
      description: `${quantity}x ${product.name} (${selectedSizeObj.label})`,
    });
    onClose();
  };

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
      : null;

  const summaryParts = [
    `${quantity}x`,
    selectedSizeObj?.label,
    selectedFlavorProducts.length > 1
      ? selectedFlavorProducts.map((f) => f.name).join(' + ')
      : product.name,
    selectedAddons.length > 0
      ? `${selectedAddons.reduce((acc, a) => acc + a.quantity, 0)} adicional(is)`
      : null,
    removedIngredients.length > 0 ? `sem ${removedIngredients.length} item(ns)` : null,
  ].filter(Boolean);

  return (
    <Modal open={Boolean(product)} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="grid grid-cols-1 md:grid-cols-12">
        {/* Coluna da imagem */}
        <div
          className={`md:col-span-5 bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800/80 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-stone-200 dark:border-stone-800 ${
            isFullBleed ? 'overflow-hidden' : 'p-6'
          }`}
        >
          {!imgError && product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={
                isFullBleed
                  ? 'w-full h-full min-h-[220px] max-h-[340px] md:max-h-none object-cover'
                  : 'w-56 h-56 object-contain'
              }
            />
          ) : (
            <Pizza className="w-20 h-20 text-[var(--color-primary,#F97316)] my-10" />
          )}
          {reviewsEnabled && avgRating && (
            <div className="p-3 text-center">
              <div className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                <span className="font-mono-tabular">{avgRating}</span>
                <span className="text-[#78716C]">({reviews.length} avaliações)</span>
              </div>
            </div>
          )}
        </div>

        {/* Coluna de personalização */}
        <div className="md:col-span-7 p-5 sm:p-6 space-y-5">
          <div>
            {editingItem && (
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary,#F97316)] mb-1">
                Editando item da sacola
              </p>
            )}
            <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              {product.name}
            </h2>
            <p className="text-sm text-[#78716C] dark:text-stone-400 mt-1.5 leading-relaxed">
              {product.description}
            </p>
          </div>

          {/* Tamanhos / Opções */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#292524] dark:text-stone-300">
              Escolha o tamanho ou opção
            </span>
            <div
              className={`grid gap-2 ${
                product.sizes.length === 1
                  ? 'grid-cols-1'
                  : product.sizes.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {product.sizes.map((size) => {
                const selected = size.id === sizeId;
                return (
                  <button
                    key={size.id}
                    type="button"
                    onClick={() => setSizeId(size.id)}
                    className={`p-3 min-h-11 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/40 text-[#292524] dark:text-orange-100'
                        : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span>{size.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)]" />}
                    </span>
                    {size.weight && (
                      <span className="block text-[11px] text-[#78716C]">{size.weight}</span>
                    )}
                    <span className="block text-xs font-mono-tabular font-semibold mt-1">
                      {formatCurrency(size.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Múltiplos sabores */}
          {multiFlavorEnabled && compatibleFlavors.length > 1 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#292524] dark:text-stone-300">
                  Combinar sabores (até {product.maxFlavors})
                </span>
                <span className="text-[11px] text-[#78716C]">
                  Regra: {product.flavorPricingRule === 'average' ? 'média dos sabores' : 'maior valor'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                {compatibleFlavors.map((flavor) => {
                  const isBase = flavor.id === product.id;
                  const checked = flavorIds.includes(flavor.id);
                  const flavorPrice =
                    flavor.sizes.find((s) => s.id === sizeId)?.price ?? flavor.basePrice;
                  return (
                    <button
                      key={flavor.id}
                      type="button"
                      disabled={isBase}
                      onClick={() => toggleFlavor(flavor.id)}
                      className={`flex items-center justify-between px-3 py-2.5 min-h-10 rounded-lg border text-xs transition-colors cursor-pointer disabled:cursor-default ${
                        checked
                          ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30 text-[#292524] dark:text-stone-100'
                          : 'border-stone-200 dark:border-stone-700 text-[#78716C] dark:text-stone-400 hover:border-stone-300'
                      }`}
                    >
                      <span className="truncate font-medium flex items-center gap-1.5">
                        {checked && <Check className="w-3 h-3 text-[var(--color-primary,#F97316)] shrink-0" />}
                        {flavor.name}
                      </span>
                      <span className="font-mono-tabular ml-2 shrink-0">
                        {formatCurrency(flavorPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Adicionais */}
          {product.addons.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#292524] dark:text-stone-300">
                Adicionais e bordas
              </span>
              <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg">
                {product.addons.map((addon) => {
                  const qty = addonCounts[addon.id] ?? 0;
                  return (
                    <div
                      key={addon.id}
                      className="flex items-center justify-between px-3 py-2.5 text-xs gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#292524] dark:text-stone-200">
                          {addon.name}
                        </span>
                        <span className="ml-2 font-mono-tabular text-[#78716C]">
                          +{formatCurrency(addon.price)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setAddonCounts((p) => ({
                              ...p,
                              [addon.id]: Math.max(0, (p[addon.id] ?? 0) - 1),
                            }))
                          }
                          disabled={qty <= 0}
                          className="w-8 h-8 rounded-md border border-stone-300 dark:border-stone-700 flex items-center justify-center cursor-pointer disabled:opacity-35"
                          aria-label={`Remover ${addon.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-5 text-center font-mono-tabular font-semibold">{qty}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAddonCounts((p) => ({
                              ...p,
                              [addon.id]: Math.min(addon.maxQty, (p[addon.id] ?? 0) + 1),
                            }))
                          }
                          disabled={qty >= addon.maxQty}
                          className="w-8 h-8 rounded-md border border-stone-300 dark:border-stone-700 flex items-center justify-center cursor-pointer disabled:opacity-35"
                          aria-label={`Adicionar ${addon.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Remoção de ingredientes */}
          {product.removableIngredients.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#292524] dark:text-stone-300">
                Remover ingredientes
              </span>
              <div className="flex flex-wrap gap-2">
                {product.removableIngredients.map((ing) => {
                  const active = removedIngredients.includes(ing);
                  return (
                    <button
                      key={ing}
                      type="button"
                      onClick={() => toggleIngredient(ing)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded-md border text-xs transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--color-secondary,#DC4938)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30 text-[var(--color-secondary,#DC4938)] dark:text-orange-200'
                          : 'border-stone-200 dark:border-stone-700 text-[#78716C] dark:text-stone-400'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      Sem {ing.toLowerCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Observações */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#292524] dark:text-stone-300">
              Observações para a cozinha
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 300))}
              rows={2}
              placeholder="Ex.: massa bem assada, cortar em 8 pedaços..."
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#F97316)]/25"
            />
          </div>

          {/* Avaliações recentes (módulo opcional) */}
          {reviewsEnabled && reviews.length > 0 && (
            <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 space-y-2">
              <span className="text-xs font-semibold text-[#292524] dark:text-stone-300">
                Últimas avaliações
              </span>
              <div className="space-y-2 max-h-28 overflow-y-auto">
                {reviews.slice(0, 3).map((r) => (
                  <div key={r.id} className="text-xs text-[#78716C] dark:text-stone-400">
                    <span className="font-semibold text-[#292524] dark:text-stone-200">
                      {r.authorName}
                    </span>{' '}
                    · <span className="font-mono-tabular text-amber-600">{r.rating}/5</span> —{' '}
                    {r.comment}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resumo ao vivo + Rodapé da ação */}
          <div className="pt-3 border-t border-stone-200/80 dark:border-stone-800 space-y-3">
            <p className="text-xs text-[#78716C] dark:text-stone-400 truncate">
              Resumo: <span className="font-medium text-[#292524] dark:text-stone-200">{summaryParts.join(' · ')}</span>
            </p>
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center border border-stone-200 dark:border-stone-700 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="p-2.5 min-h-11 min-w-10 flex items-center justify-center text-[#78716C] hover:text-[#292524] cursor-pointer disabled:opacity-35"
                  aria-label="Diminuir quantidade"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-semibold font-mono-tabular">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                  disabled={quantity >= 20}
                  className="p-2.5 min-h-11 min-w-10 flex items-center justify-center text-[#78716C] hover:text-[#292524] cursor-pointer disabled:opacity-35"
                  aria-label="Aumentar quantidade"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <Button size="lg" onClick={handleConfirm} disabled={!canConfirm} className="flex-1 justify-between">
                <span>{editingItem ? 'Salvar alterações' : 'Adicionar à sacola'}</span>
                <motion.span
                  key={unitPrice * quantity}
                  initial={{ scale: 1.08 }}
                  animate={{ scale: 1 }}
                  transition={popSpringTransition}
                  className="font-mono-tabular"
                >
                  {formatCurrency(unitPrice * quantity)}
                </motion.span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
