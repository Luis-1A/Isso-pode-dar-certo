import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useCart } from '../../app/providers/CartProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { couponsService } from '../../services/coupons/couponsService';
import { calculateCartTotals } from '../../utils/pricing';
import { formatCurrency } from '../../utils/formatters';
import { Drawer } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';

export function CartDrawer() {
  const navigate = useNavigate();
  const {
    items,
    drawerOpen,
    closeDrawer,
    updateQuantity,
    removeItem,
    appliedCoupon,
    setAppliedCoupon,
  } = useCart();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [couponInput, setCouponInput] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const couponsEnabled = isModuleActive('coupons');
  const checkoutEnabled = isModuleActive('checkout');
  const totals = calculateCartTotals(items, 'delivery', settings.deliveryFee, appliedCoupon);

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

  const belowMinimum = totals.subtotal < settings.minOrderValue;

  return (
    <Drawer open={drawerOpen} onClose={closeDrawer} title="Sua Sacola">
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Sua sacola está vazia
          </p>
          <p className="text-xs text-zinc-500 max-w-xs">
            Escolha uma pizza no cardápio e personalize tamanho, sabores e bordas.
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between">
          <div className="p-5 space-y-4">
            {items.map((item) => (
              <div
                key={item.itemKey}
                className="flex gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800"
              >
                <img
                  src={item.imageUrl}
                  alt={item.productName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-lg bg-zinc-100 dark:bg-zinc-800 object-contain p-1 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                      {item.customization.flavorNames.length > 1
                        ? item.customization.flavorNames.join(' + ')
                        : item.productName}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.itemKey)}
                      className="text-zinc-400 hover:text-red-600 p-0.5 cursor-pointer"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-zinc-500">Tamanho: {item.customization.sizeLabel}</p>
                  {item.customization.addons.length > 0 && (
                    <p className="text-xs text-zinc-500">
                      Adicionais:{' '}
                      {item.customization.addons
                        .map((a) => `${a.quantity}x ${a.name}`)
                        .join(', ')}
                    </p>
                  )}
                  {item.customization.removedIngredients.length > 0 && (
                    <p className="text-xs text-zinc-500">
                      Sem: {item.customization.removedIngredients.join(', ')}
                    </p>
                  )}
                  {item.customization.notes && (
                    <p className="text-xs text-zinc-500 italic">“{item.customization.notes}”</p>
                  )}

                  <div className="pt-2 flex items-center justify-between">
                    <div className="inline-flex items-center border border-zinc-200 dark:border-zinc-700 rounded-md">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.itemKey, item.quantity - 1)}
                        className="p-1.5 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                        aria-label="Diminuir"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold font-mono-tabular">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.itemKey, item.quantity + 1)}
                        className="p-1.5 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                        aria-label="Aumentar"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-sm font-semibold font-mono-tabular text-zinc-900 dark:text-zinc-100">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))}

            {couponsEnabled && (
              <div className="pt-1 space-y-2">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-orange-600" />
                  Cupom de desconto
                </label>
                {appliedCoupon ? (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200">
                    <span className="font-mono-tabular font-semibold">{appliedCoupon.code}</span>
                    <button
                      type="button"
                      onClick={() => setAppliedCoupon(null)}
                      className="underline cursor-pointer"
                    >
                      Remover
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Ex.: SUAS10"
                      className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs uppercase font-mono-tabular"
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

          <div className="p-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                <span>Subtotal</span>
                <span className="font-mono-tabular">{formatCurrency(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Desconto</span>
                  <span className="font-mono-tabular">-{formatCurrency(totals.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                <span>Entrega estimada (padrão)</span>
                <span className="font-mono-tabular">{formatCurrency(totals.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <span>Total estimado</span>
                <span className="font-mono-tabular">{formatCurrency(totals.total)}</span>
              </div>
            </div>

            {belowMinimum && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Pedido mínimo de {formatCurrency(settings.minOrderValue)} para finalizar.
              </p>
            )}

            {checkoutEnabled ? (
              <Button
                size="lg"
                className="w-full"
                disabled={belowMinimum}
                onClick={handleGoCheckout}
              >
                Ir para o checkout
              </Button>
            ) : (
              <p className="text-xs text-zinc-500 text-center">
                Módulo de checkout desativado nesta instalação.
              </p>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
