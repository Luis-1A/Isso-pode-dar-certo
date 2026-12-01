import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, ShieldCheck, ArrowLeft, ArrowRight, Copy } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useCart } from '../../app/providers/CartProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { checkoutConfig } from '../../config/checkout';
import { customerCheckoutSchema } from '../../schemas/domain';
import { customersService } from '../../services/customers/customersService';
import { ordersService, type ServerQuoteResponse } from '../../services/orders/ordersService';
import { createId, createIdempotencyKey, formatCurrency } from '../../utils/formatters';
import { pageVariants } from '../../customization/animations/presets';
import type { Address, DeliveryMode, PaymentMethod } from '../../types/domain';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/Feedback';

interface CheckoutDraft {
  customerName: string;
  customerPhone: string;
  deliveryMode: DeliveryMode;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  zipCode: string;
  reference: string;
  paymentMethod: PaymentMethod;
  changeFor: string;
  scheduledFor: string;
  notes: string;
}

const DEFAULT_DRAFT: CheckoutDraft = {
  customerName: '',
  customerPhone: '',
  deliveryMode: 'delivery',
  street: '',
  number: '',
  complement: '',
  neighborhood: 'Centro (Demo)',
  city: 'São Paulo',
  zipCode: '',
  reference: '',
  paymentMethod: 'pix',
  changeFor: '',
  scheduledFor: '',
  notes: '',
};

const GUEST_ID_STORAGE_KEY = 'pizza_suas_guest_id';
const SAVED_ADDRESSES_KEY = 'pizza_suas_saved_addresses';

function getOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,100}$/.test(existing)) return existing;
    const fresh = `guest_${createId('cli')}`;
    localStorage.setItem(GUEST_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return `guest_${createId('cli')}`;
  }
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, appliedCoupon, clearCart } = useCart();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const schedulingEnabled = isModuleActive('scheduling');

  const [step, setStep] = useState<number>(1);
  const [draft, setDraft] = useState<CheckoutDraft>(() => {
    try {
      const saved = localStorage.getItem(checkoutConfig.draftStorageKey);
      return saved ? { ...DEFAULT_DRAFT, ...JSON.parse(saved) } : DEFAULT_DRAFT;
    } catch {
      return DEFAULT_DRAFT;
    }
  });
  const [savedAddresses, setSavedAddresses] = useState<Address[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_ADDRESSES_KEY);
      return raw ? (JSON.parse(raw) as Address[]) : [];
    } catch {
      return [];
    }
  });
  const [serverQuote, setServerQuote] = useState<ServerQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    trackingCode: string;
    trackingToken: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => {
    const existing = localStorage.getItem(checkoutConfig.idempotencyStorageKey);
    if (existing) return existing;
    const fresh = createIdempotencyKey();
    localStorage.setItem(checkoutConfig.idempotencyStorageKey, fresh);
    return fresh;
  });

  useEffect(() => {
    try {
      localStorage.setItem(checkoutConfig.draftStorageKey, JSON.stringify(draft));
    } catch {
      // ignore
    }
  }, [draft]);

  useEffect(() => {
    if (!user?.emailVerified) return;
    setDraft((prev) => ({
      ...prev,
      customerName: prev.customerName || user.displayName || '',
    }));
    void customersService.getPrivateProfile(user.uid).then((profile) => {
      if (!profile) return;
      if (profile.addresses?.length) {
        setSavedAddresses(profile.addresses);
      }
      setDraft((prev) => ({
        ...prev,
        customerPhone: prev.customerPhone || profile.phone || '',
      }));
      if (profile.addresses?.length > 0 && !draft.street) {
        const first = profile.addresses[0];
        setDraft((prev) => ({
          ...prev,
          street: first.street,
          number: first.number,
          complement: first.complement || '',
          neighborhood: first.neighborhood,
          city: first.city,
          zipCode: first.zipCode,
          reference: first.reference || '',
        }));
      }
    });
  }, [user]);

  const activeZones = settings.deliveryZones.filter((z) => z.active);

  const loadServerQuote = async () => {
    setQuoteLoading(true);
    try {
      const quote = await ordersService.validateOrderOnServer({
        items,
        deliveryMode: draft.deliveryMode,
        neighborhood: draft.deliveryMode === 'delivery' ? draft.neighborhood : undefined,
        couponCode: appliedCoupon?.code,
        scheduledFor: schedulingEnabled && draft.scheduledFor ? draft.scheduledFor : undefined,
      });
      setServerQuote(quote);
      return true;
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro na validação do pedido',
        description: err instanceof Error ? err.message : 'Verifique os dados e tente novamente.',
      });
      return false;
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      if (draft.customerName.trim().length < 2 || draft.customerPhone.trim().length < 8) {
        showToast({ tone: 'error', title: 'Informe nome completo e telefone válido' });
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (draft.deliveryMode === 'pickup') {
        setStep(4);
      } else {
        setStep(3);
      }
      return;
    }

    if (step === 3) {
      if (
        draft.deliveryMode === 'delivery' &&
        (draft.street.trim().length < 3 || draft.number.trim().length < 1 || draft.zipCode.trim().length < 5)
      ) {
        showToast({ tone: 'error', title: 'Preencha rua, número e CEP para entrega' });
        return;
      }
      setStep(4);
      return;
    }

    if (step === 4) {
      const ok = await loadServerQuote();
      if (ok) setStep(5);
      return;
    }
  };

  const handleBack = () => {
    if (step === 4 && draft.deliveryMode === 'pickup') {
      setStep(2);
      return;
    }
    setStep((s) => Math.max(1, s - 1));
  };

  const handleCopyPix = async () => {
    if (!settings.pixKey) return;
    try {
      await navigator.clipboard.writeText(settings.pixKey);
      showToast({ tone: 'success', title: 'Chave Pix copiada' });
    } catch {
      showToast({ tone: 'info', title: 'Copie a chave Pix manualmente' });
    }
  };

  const handleConfirmOrder = async () => {
    if (submitting) return;

    const addressObj: Address | undefined =
      draft.deliveryMode === 'delivery'
        ? {
            id: createId('addr'),
            label: 'Entrega',
            street: draft.street.trim(),
            number: draft.number.trim(),
            complement: draft.complement.trim(),
            neighborhood: draft.neighborhood.trim(),
            city: draft.city.trim(),
            zipCode: draft.zipCode.trim(),
            reference: draft.reference.trim(),
          }
        : undefined;

    const validation = customerCheckoutSchema.safeParse({
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      deliveryMode: draft.deliveryMode,
      address: addressObj,
      paymentMethod: draft.paymentMethod,
      changeFor: draft.paymentMethod === 'cash' && draft.changeFor ? Number(draft.changeFor) : undefined,
      couponCode: appliedCoupon?.code,
      scheduledFor: schedulingEnabled && draft.scheduledFor ? draft.scheduledFor : undefined,
      notes: draft.notes,
    });

    if (!validation.success) {
      showToast({
        tone: 'error',
        title: 'Dados inválidos',
        description: validation.error.issues[0]?.message,
      });
      return;
    }

    const effectiveUserId = user?.uid ?? getOrCreateGuestId();

    setSubmitting(true);
    try {
      const created = await ordersService.createOrder({
        userId: effectiveUserId,
        idempotencyKey,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone,
        deliveryMode: draft.deliveryMode,
        address: addressObj,
        paymentMethod: draft.paymentMethod,
        changeFor:
          draft.paymentMethod === 'cash' && draft.changeFor ? Number(draft.changeFor) : undefined,
        items,
        couponCode: appliedCoupon?.code,
        scheduledFor: schedulingEnabled && draft.scheduledFor ? draft.scheduledFor : undefined,
        notes: draft.notes,
        estimatedMinutes: serverQuote?.estimatedMinutes ?? settings.estimatedMinutes,
      });

      if (addressObj) {
        const nextAddresses = [
          addressObj,
          ...savedAddresses.filter((a) => a.street !== addressObj.street || a.number !== addressObj.number),
        ].slice(0, 5);
        setSavedAddresses(nextAddresses);
        try {
          localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(nextAddresses));
        } catch {
          // ignore
        }
        if (user?.emailVerified) {
          await customersService.updatePrivateProfile(user.uid, {
            email: user.email || '',
            phone: draft.customerPhone.trim(),
            addresses: nextAddresses,
          });
        }
      }

      clearCart();
      localStorage.removeItem(checkoutConfig.idempotencyStorageKey);
      const nextKey = createIdempotencyKey();
      localStorage.setItem(checkoutConfig.idempotencyStorageKey, nextKey);
      setIdempotencyKey(nextKey);

      setConfirmedOrder(created);
      setStep(6);
      showToast({ tone: 'success', title: `Pedido ${created.trackingCode} confirmado!` });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Falha ao confirmar pedido',
        description: err instanceof Error ? err.message : 'Tente novamente sem perder seus itens.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0 && !confirmedOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title="Sua sacola está vazia"
          description="Adicione itens do cardápio antes de acessar o checkout."
          actionLabel="Voltar ao cardápio"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6"
    >
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
            Finalizar Pedido · {settings.storeName}
          </h1>
          <p className="text-sm text-[#78716C] mt-1">
            Etapa {step} de {checkoutConfig.steps.length} · {checkoutConfig.steps[step - 1]?.label}
          </p>
        </div>
        {step < 6 && (
          <Link to="/" className="text-sm text-[#78716C] hover:text-[#F97316]">
            Voltar ao cardápio
          </Link>
        )}
      </div>

      {/* Indicador linear de progresso */}
      <div className="grid grid-cols-6 gap-2">
        {checkoutConfig.steps.map((s) => (
          <div key={s.id} className="space-y-1">
            <div
              className={`h-1.5 rounded-full transition-colors ${
                s.id <= step ? 'bg-[#F97316]' : 'bg-stone-200 dark:bg-stone-800'
              }`}
            />
            <span className="hidden sm:block text-[11px] text-[#78716C] truncate">{s.label}</span>
          </div>
        ))}
      </div>

      <Card padding="lg">
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                1. Identificação do Cliente
              </h2>
              <p className="text-xs text-[#78716C] mt-0.5">
                Pedido direto sem necessidade de cadastro ou login.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome completo"
                value={draft.customerName}
                onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                placeholder="Seu nome"
              />
              <Input
                label="Telefone / WhatsApp"
                value={draft.customerPhone}
                onChange={(e) => setDraft({ ...draft, customerPhone: e.target.value })}
                placeholder="(11) 99999-0000"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
              2. Entrega ou Retirada
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {settings.acceptDelivery && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, deliveryMode: 'delivery' })}
                  className={`p-4 rounded-xl border text-left cursor-pointer transition-colors ${
                    draft.deliveryMode === 'delivery'
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/30'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                    Entrega no endereço
                  </p>
                  <p className="text-xs text-[#78716C] mt-1">
                    Tempo médio ~{settings.estimatedMinutes} minutos
                  </p>
                </button>
              )}
              {settings.acceptPickup && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, deliveryMode: 'pickup' })}
                  className={`p-4 rounded-xl border text-left cursor-pointer transition-colors ${
                    draft.deliveryMode === 'pickup'
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/30'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                    Retirada no balcão
                  </p>
                  <p className="text-xs text-[#78716C] mt-1">
                    Sem taxa de entrega · {settings.address}
                  </p>
                </button>
              )}
            </div>

            {schedulingEnabled && (
              <div className="pt-2">
                <Input
                  label="Agendar horário (opcional)"
                  type="datetime-local"
                  value={draft.scheduledFor}
                  onChange={(e) => setDraft({ ...draft, scheduledFor: e.target.value })}
                  hint="Deixe em branco para receber o mais rápido possível."
                />
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
              3. Endereço de Entrega
            </h2>
            {savedAddresses.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                  Endereços salvos
                </span>
                <div className="flex flex-wrap gap-2">
                  {savedAddresses.map((addr) => (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          street: addr.street,
                          number: addr.number,
                          complement: addr.complement || '',
                          neighborhood: addr.neighborhood,
                          city: addr.city,
                          zipCode: addr.zipCode,
                          reference: addr.reference || '',
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs hover:border-[#F97316] cursor-pointer"
                    >
                      {addr.street}, {addr.number} — {addr.neighborhood}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Rua / Avenida"
                  value={draft.street}
                  onChange={(e) => setDraft({ ...draft, street: e.target.value })}
                  placeholder="Rua das Flores"
                />
              </div>
              <Input
                label="Número"
                value={draft.number}
                onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                placeholder="420"
              />
              <Input
                label="Complemento"
                value={draft.complement}
                onChange={(e) => setDraft({ ...draft, complement: e.target.value })}
                placeholder="Apto 34"
              />
              <Select
                label="Bairro"
                value={draft.neighborhood}
                onChange={(e) => setDraft({ ...draft, neighborhood: e.target.value })}
                options={
                  activeZones.length > 0
                    ? activeZones.map((z) => ({
                        value: z.neighborhood,
                        label: `${z.neighborhood} (${formatCurrency(z.fee)})`,
                      }))
                    : [{ value: 'Centro (Demo)', label: 'Centro (Demo)' }]
                }
              />
              <Input
                label="CEP"
                value={draft.zipCode}
                onChange={(e) => setDraft({ ...draft, zipCode: e.target.value })}
                placeholder="04100-000"
              />
              <div className="sm:col-span-2">
                <Input
                  label="Cidade"
                  value={draft.city}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                />
              </div>
              <Input
                label="Referência"
                value={draft.reference}
                onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
                placeholder="Portão cinza"
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
              4. Forma de Pagamento
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {settings.paymentMethods.includes('pix') && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, paymentMethod: 'pix' })}
                  className={`p-4 rounded-xl border text-left cursor-pointer ${
                    draft.paymentMethod === 'pix'
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/30'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <p className="text-sm font-semibold">Pix</p>
                  <p className="text-xs text-[#78716C] mt-1">Chave Pix da loja</p>
                </button>
              )}
              {settings.paymentMethods.includes('card_on_delivery') && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, paymentMethod: 'card_on_delivery' })}
                  className={`p-4 rounded-xl border text-left cursor-pointer ${
                    draft.paymentMethod === 'card_on_delivery'
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/30'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <p className="text-sm font-semibold">Cartão na entrega</p>
                  <p className="text-xs text-[#78716C] mt-1">Débito ou crédito na maquininha</p>
                </button>
              )}
              {settings.paymentMethods.includes('cash') && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, paymentMethod: 'cash' })}
                  className={`p-4 rounded-xl border text-left cursor-pointer ${
                    draft.paymentMethod === 'cash'
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/30'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  <p className="text-sm font-semibold">Dinheiro</p>
                  <p className="text-xs text-[#78716C] mt-1">Informe se precisa de troco</p>
                </button>
              )}
            </div>

            {draft.paymentMethod === 'pix' && settings.pixKey && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FFF7ED]/70 dark:bg-stone-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                    Chave Pix configurada
                  </p>
                  <p className="text-xs font-mono-tabular text-[#78716C] break-all">
                    {settings.pixKey}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCopyPix()}>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar Pix
                </Button>
              </div>
            )}

            {draft.paymentMethod === 'cash' && (
              <Input
                label="Troco para quanto? (R$)"
                type="number"
                value={draft.changeFor}
                onChange={(e) => setDraft({ ...draft, changeFor: e.target.value })}
                placeholder="Ex.: 100"
              />
            )}

            <Input
              label="Observações gerais do pedido (opcional)"
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="Ex.: interfone não funciona, ligar ao chegar"
            />
          </div>
        )}

        {step === 5 && serverQuote && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                5. Revisão Oficial do Pedido
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                Valores recalculados no servidor
              </span>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl">
              {serverQuote.validatedItems.map((item, idx) => (
                <div key={idx} className="p-3.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-[#292524] dark:text-stone-100">
                      {item.quantity}x {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} ({item.sizeLabel})
                    </p>
                    {item.addons.length > 0 && (
                      <p className="text-xs text-[#78716C]">
                        Adicionais: {item.addons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="font-mono-tabular font-semibold">
                    {formatCurrency(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#78716C] dark:text-stone-400 bg-[#FFF7ED]/70 dark:bg-stone-900/60 p-4 rounded-xl">
              <div className="space-y-1">
                <p className="font-semibold text-[#292524] dark:text-stone-100">Cliente e Entrega</p>
                <p>{draft.customerName} · {draft.customerPhone}</p>
                <p>
                  {draft.deliveryMode === 'delivery'
                    ? `${draft.street}, ${draft.number} — ${draft.neighborhood}`
                    : `Retirada no balcão (${settings.address})`}
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono-tabular">{formatCurrency(serverQuote.subtotal)}</span>
                </div>
                {serverQuote.discount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Desconto ({serverQuote.appliedCouponCode})</span>
                    <span className="font-mono-tabular">-{formatCurrency(serverQuote.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Taxa de entrega</span>
                  <span className="font-mono-tabular">{formatCurrency(serverQuote.deliveryFee)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-1 border-t border-stone-200 dark:border-stone-800">
                  <span>Total final</span>
                  <span className="font-mono-tabular">{formatCurrency(serverQuote.total)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 6 && confirmedOrder && (
          <div className="py-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              Pedido Confirmado!
            </h2>
            <p className="text-sm text-[#78716C] dark:text-stone-400">
              Código do pedido:{' '}
              <span className="font-mono-tabular font-bold text-[#292524] dark:text-stone-100">
                {confirmedOrder.trackingCode}
              </span>
            </p>
            {draft.paymentMethod === 'pix' && settings.pixKey && (
              <div className="max-w-md mx-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FFF7ED]/70 dark:bg-stone-900 p-4 text-left space-y-2">
                <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                  Chave Pix para pagamento
                </p>
                <p className="text-xs font-mono-tabular text-[#78716C] break-all">
                  {settings.pixKey}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCopyPix()}>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar chave Pix
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link to={`/rastrear/${confirmedOrder.trackingToken}`}>
                <Button size="lg">Acompanhar pedido em tempo real</Button>
              </Link>
              <Link to="/">
                <Button variant="outline" size="lg">
                  Voltar ao cardápio
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* Barra de navegação entre etapas */}
        {step < 6 && (
          <div className="mt-8 pt-5 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between">
            <Button
              variant="outline"
              disabled={step === 1 || submitting}
              onClick={handleBack}
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </Button>

            {step < 5 ? (
              <Button onClick={() => void handleNext()} loading={quoteLoading}>
                Continuar
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button onClick={() => void handleConfirmOrder()} loading={submitting} size="lg">
                Confirmar e enviar pedido
              </Button>
            )}
          </div>
        )}
      </Card>
    </motion.div>
  );
}
