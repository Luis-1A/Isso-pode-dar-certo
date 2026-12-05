import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clock, Minus, Pencil, Pizza, Plus, Tag, Trash2 } from 'lucide-react';
import { useCart } from '../../app/providers/CartProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { couponsService } from '../../services/coupons/couponsService';
import { promotionsService } from '../../services/promotions/promotionsService';
import { calculateCartTotals, isStoreCurrentlyOpen } from '../../utils/pricing';
import { evaluatePromotionsAndCombos } from '../../utils/promotionsEngine';
import { formatCurrency } from '../../utils/formatters';
import { cartItemVariants, popSpringTransition } from '../../customization/animations/presets';
import { Drawer } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import type { Combo, Promotion } from '../../types/domain';

export function CartDrawer() {
  const navigate = useNavigate();
  const {
    items,
    drawerOpen,
    closeDrawer,
    openItemEditor,
    updateQuantity,
    removeItem,
    clearCart,
    appliedCoupon,
    setAppliedCoupon,
    totalItemsCount,
  } = useCart();
  const { settings, products, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [couponInput, setCouponInput] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);

  const couponsEnabled = isModuleActive('coupons');
  const promotionsEnabled = isModuleActive('promotions');
  const checkoutEnabled = isModuleActive('checkout');
  const schedulingEnabled = isModuleActive('scheduling');

  useEffect(() => {
    if (!promotionsEnabled) {
      setCombos([]);
      setPromotions([]);
      return;
    }
    const uCombos = promotionsService.subscribeActiveCombos(setCombos);
    const uPromos = promotionsService.subscribeActivePromotions(setPromotions);
    return () => {
      uCombos();
      uPromos();
    };
  }, [promotionsEnabled]);

  const openStatus = useMemo(() => isStoreCurrentlyOpen(settings), [settings]);
  const defaultPreviewMode = settings.acceptDelivery ? 'delivery' : 'pickup';
  const baseTotals = calculateCartTotals(
    items,
    defaultPreviewMode,
    settings.deliveryFee,
    appliedCoupon
  );
  const promoEval = useMemo(
    () =>
      promotionsEnabled
        ? evaluatePromotionsAndCombos({
            items,
            products,
            combos,
            promotions,
            subtotal: baseTotals.subtotal,
            coupon: appliedCoupon,
          })
        : {
            comboDiscount: 0,
            promoDiscount: 0,
            couponDiscount: baseTotals.discount,
            totalDiscount: baseTotals.discount,
            appliedComboIds: [] as string[],
            appliedPromotionIds: [] as string[],
            appliedCouponCode: appliedCoupon?.code,
          },
    [promotionsEnabled, items, products, combos, promotions, baseTotals.subtotal, baseTotals.discount, appliedCoupon]
  );

  const totals = {
    subtotal: baseTotals.subtotal,
    discount: promoEval.totalDiscount,
    deliveryFee: baseTotals.deliveryFee,
    total: Number(
      Math.max(0, baseTotals.subtotal - promoEval.totalDiscount + baseTotals.deliveryFee).toFixed(2)
    ),
  };

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCheckingCoupon(true);
    try {
      const found = await couponsService.getCouponByCode(code);
      if (!found || !found.active) {
        showToast({ tone: 'error', title: 'Cupom inválido ou inativo' });
        return;
      }
      if (found.usedCount >= found.maxUses) {
        showToast({ tone: 'error', title: 'Cupom esgotado' });
        return;
      }
      if (found.expiresAt && new Date(found.expiresAt).getTime() < Date.now()) {
        showToast({ tone: 'error', title: 'Cupom expirado' });
        return;
      }
      if (totals.subtotal < found.minOrderValue) {
        showToast({
          tone: 'error',
          title: 'Valor mínimo não atingido',
          description: `Este cupom requer pedido mínimo de ${formatCurrency(found.minOrderValue)}.`,
        });
        return;
      }
      setAppliedCoupon(found);
      setCouponInput('');
      showToast({ tone: 'success', title: `Cupom ${found.code} aplicado!` });
    } catch {
      showToast({ tone: 'error', title: 'Não foi possível validar o cupom' });
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleGoCheckout = () => {
    closeDrawer();
    navigate('/checkout');
  };

  const handleExploreMenu = () => {
    closeDrawer();
    navigate('/');
    window.setTimeout(() => {
      document.getElementById('cardapio')?.scrollIntoView({ behavior: 'smooth' });
    }, 120);
  };

  const belowMinimum = totals.subtotal < settings.minOrderValue;
  const remainingForMinimum = Math.max(0, settings.minOrderValue - totals.subtotal);
  const couponBelowMin = Boolean(appliedCoupon && totals.subtotal < appliedCoupon.minOrderValue);

  return (
    <Drawer
      open={drawerOpen}
      onClose={closeDrawer}
      title={totalItemsCount > 0 ? `Sua Sacola (${totalItemsCount})` : 'Sua Sacola'}
    >
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 flex items-center justify-center text-[var(--color-primary,#F97316)]">
            <Pizza className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <p className="text-base font-semibold text-[#292524] dark:text-stone-100">
              Sua sacola está vazia
            </p>
            <p className="text-xs text-[#78716C] dark:text-stone-400 max-w-xs leading-relaxed">
              Escolha uma pizza no cardápio e personalize tamanho, sabores e bordas do seu jeito.
            </p>
          </div>
          <Button size="md" onClick={handleExploreMenu}>
            Explorar cardápio
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between">
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between text-xs text-[#78716C]">
              <span>
                {totalItemsCount} {totalItemsCount === 1 ? 'item selecionado' : 'itens selecionados'}
              </span>
              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearCart();
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    Confirmar limpeza
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-[#78716C] hover:underline cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="hover:text-[#DC2626] transition-colors cursor-pointer"
                >
                  Limpar sacola
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {items.map((item) => {
                const productExists = products.some((p) => p.id === item.productId && p.active);
                return (
                  <motion.div
                    key={item.itemKey}
                    layout
                    variants={cartItemVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="flex gap-3 pb-4 border-b border-stone-100 dark:border-stone-800"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-lg bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#292524] dark:text-stone-100 leading-tight">
                          {item.customization.flavorNames.length > 1
                            ? item.customization.flavorNames.join(' + ')
                            : item.productName}
                        </p>
                        <div className="flex items-center gap-1 shrink-0">
                          {productExists && (
                            <button
                              type="button"
                              onClick={() => openItemEditor(item)}
                              className="p-1.5 rounded-md text-[#78716C] hover:text-[var(--color-primary,#F97316)] hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                              aria-label={`Editar ${item.productName}`}
                              title="Editar personalização"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeItem(item.itemKey)}
                            className="p-1.5 rounded-md text-[#78716C] hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            aria-label={`Remover ${item.productName}`}
                            title="Remover item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[#78716C] dark:text-stone-400">
                        Tamanho: {item.customization.sizeLabel}
                      </p>
                      {item.customization.addons.length > 0 && (
                        <p className="text-xs text-[#78716C] dark:text-stone-400">
                          Adicionais:{' '}
                          {item.customization.addons
                            .map((a) => `${a.quantity}x ${a.name}`)
                            .join(', ')}
                        </p>
                      )}
                      {item.customization.removedIngredients.length > 0 && (
                        <p className="text-xs text-[#78716C] dark:text-stone-400">
                          Sem: {item.customization.removedIngredients.join(', ')}
                        </p>
                      )}
                      {item.customization.notes && (
                        <p className="text-xs text-[#78716C] dark:text-stone-400 italic">
                          “{item.customization.notes}”
                        </p>
                      )}

                      <div className="pt-2 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-stone-200 dark:border-stone-700 rounded-lg">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.itemKey, item.quantity - 1)}
                            className="w-8 h-8 flex items-center justify-center text-[#78716C] hover:text-[#292524] dark:hover:text-stone-100 cursor-pointer"
                            aria-label="Diminuir quantidade"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <motion.span
                            key={item.quantity}
                            initial={{ scale: 1.15 }}
                            animate={{ scale: 1 }}
                            transition={popSpringTransition}
                            className="px-2.5 text-xs font-semibold font-mono-tabular"
                          >
                            {item.quantity}
                          </motion.span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.itemKey, item.quantity + 1)}
                            className="w-8 h-8 flex items-center justify-center text-[#78716C] hover:text-[#292524] dark:hover:text-stone-100 cursor-pointer"
                            aria-label="Aumentar quantidade"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-sm font-semibold font-mono-tabular text-[#292524] dark:text-stone-100">
                          {formatCurrency(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {couponsEnabled && (
              <div className="pt-1 space-y-2">
                <label className="text-xs font-medium text-[#292524] dark:text-stone-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)]" />
                  Cupom de desconto
                </label>
                {appliedCoupon ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-900">
                      <div>
                        <span className="font-mono-tabular font-semibold">{appliedCoupon.code}</span>
                        <span className="ml-2 text-emerald-700 dark:text-emerald-300">
                          {appliedCoupon.discountType === 'percentage'
                            ? `${appliedCoupon.value}% OFF`
                            : `${formatCurrency(appliedCoupon.value)} OFF`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAppliedCoupon(null)}
                        className="underline cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                    {couponBelowMin && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300">
                        Adicione mais {formatCurrency(appliedCoupon.minOrderValue - totals.subtotal)} para ativar o cupom {appliedCoupon.code}.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleApplyCoupon();
                        }
                      }}
                      placeholder="Ex.: SUAS10"
                      className="flex-1 min-h-10 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs uppercase font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#F97316)]/25"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      loading={checkingCoupon}
                      onClick={() => void handleApplyCoupon()}
                    >
                      Aplicar
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-5 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 space-y-3">
            {!openStatus.isOpen && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Loja fechada no momento ({openStatus.reason}).
                  {schedulingEnabled ? ' Você pode agendar no checkout.' : ''}
                </span>
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#78716C] dark:text-stone-400">
                <span>Produtos ({totalItemsCount} {totalItemsCount === 1 ? 'item' : 'itens'})</span>
                <span className="font-mono-tabular">{formatCurrency(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>
                    Desconto{promoEval.appliedCouponCode ? ` (${promoEval.appliedCouponCode})` : promoEval.comboDiscount > 0 ? ' (combo/promoção)' : ''}
                  </span>
                  <span className="font-mono-tabular">-{formatCurrency(totals.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#78716C] dark:text-stone-400">
                <span>
                  {defaultPreviewMode === 'delivery'
                    ? 'Entrega estimada (padrão)'
                    : 'Retirada no balcão'}
                </span>
                <span className="font-mono-tabular">
                  {defaultPreviewMode === 'delivery' ? formatCurrency(totals.deliveryFee) : 'Grátis'}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-2 border-t border-stone-200 dark:border-stone-800">
                <span>Total estimado</span>
                <motion.span
                  key={totals.total}
                  initial={{ scale: 1.06 }}
                  animate={{ scale: 1 }}
                  transition={popSpringTransition}
                  className="font-mono-tabular"
                >
                  {formatCurrency(totals.total)}
                </motion.span>
              </div>
            </div>

            {belowMinimum && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Faltam {formatCurrency(remainingForMinimum)} para atingir o pedido mínimo de{' '}
                {formatCurrency(settings.minOrderValue)}.
              </p>
            )}

            {checkoutEnabled ? (
              <Button
                size="lg"
                className="w-full justify-between"
                disabled={belowMinimum}
                onClick={handleGoCheckout}
              >
                <span>Finalizar pedido</span>
                <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                  {formatCurrency(totals.total)}
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Button>
            ) : (
              <p className="text-xs text-[#78716C] text-center">
                Checkout online desativado nesta instalação.
              </p>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
