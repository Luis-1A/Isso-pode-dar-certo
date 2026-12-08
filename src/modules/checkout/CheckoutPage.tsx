import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  KeyRound,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useCart } from '../../app/providers/CartProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { checkoutConfig } from '../../config/checkout';
import { customerCheckoutSchema } from '../../schemas/domain';
import { customersService } from '../../services/customers/customersService';
import { ordersService, type ServerQuoteResponse } from '../../services/orders/ordersService';
import { promotionsService } from '../../services/promotions/promotionsService';
import { loyaltyService } from '../../services/loyalty/loyaltyService';
import { calculateCartTotals, isStoreCurrentlyOpen } from '../../utils/pricing';
import { evaluatePromotionsAndCombos } from '../../utils/promotionsEngine';
import { generateAvailableSlots } from '../../utils/scheduling';
import {
  DEFAULT_LOYALTY_SETTINGS,
  calculatePointsRedemptionDiscount,
} from '../../utils/loyaltyEngine';
import {
  createId,
  createIdempotencyKey,
  formatCepBR,
  formatCurrency,
  formatDateTime,
  formatPaymentMethodLabel,
  formatPhoneBR,
  onlyDigits,
} from '../../utils/formatters';
import {
  celebrationBadgeVariants,
  pageVariants,
  popSpringTransition,
  stepPanelVariants,
} from '../../customization/animations/presets';
import type {
  Address,
  Combo,
  DeliveryMode,
  LoyaltyAccount,
  LoyaltySettings,
  Order,
  PaymentMethod,
  Promotion,
} from '../../types/domain';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { Alert, EmptyState } from '../../components/ui/Feedback';

interface CheckoutDraft {
  customerName: string;
  customerPhone: string;
  whatsappOptIn: boolean;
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

interface ConfirmedOrderSnapshot {
  orderId: string;
  trackingCode: string;
  trackingToken: string;
  createdAt: string;
  estimatedMinutes: number;
  customerName: string;
  customerPhone: string;
  deliveryMode: DeliveryMode;
  addressText: string;
  pickupInstructions?: string;
  paymentMethod: PaymentMethod;
  changeFor?: number;
  notes?: string;
  scheduledFor?: string;
  items: Order['items'];
  subtotal: number;
  discount: number;
  comboDiscount?: number;
  promoDiscount?: number;
  loyaltyDiscount?: number;
  loyaltyPointsUsed?: number;
  appliedCouponCode?: string;
  deliveryFee: number;
  total: number;
}

const DEFAULT_DRAFT: CheckoutDraft = {
  customerName: '',
  customerPhone: '',
  whatsappOptIn: true,
  deliveryMode: 'delivery',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  zipCode: '',
  reference: '',
  paymentMethod: 'pix',
  changeFor: '',
  scheduledFor: '',
  notes: '',
};

const GUEST_ID_STORAGE_KEY = 'pizza_suas_guest_id';
const SAVED_ADDRESSES_KEY = 'pizza_suas_saved_addresses';
const CONFIRMED_SNAPSHOT_KEY = 'pizza_suas_confirmed_snapshot_v1';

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

function loadConfirmedSnapshot(): ConfirmedOrderSnapshot | null {
  try {
    const raw = sessionStorage.getItem(CONFIRMED_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ConfirmedOrderSnapshot;
  } catch {
    return null;
  }
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, appliedCoupon, clearCart, totalItemsCount } = useCart();
  const { settings, products, isModuleActive } = useStore();
  const { showToast } = useToast();

  const schedulingEnabled =
    isModuleActive('scheduling') && (settings.schedulingConfig?.enabled ?? true);
  const promotionsEnabled = isModuleActive('promotions');
  const loyaltyEnabled = isModuleActive('loyalty');

  const openStatus = useMemo(() => isStoreCurrentlyOpen(settings), [settings]);
  const activeZones = useMemo(
    () => settings.deliveryZones.filter((z) => z.active),
    [settings.deliveryZones]
  );

  const [confirmedSnapshot, setConfirmedSnapshot] = useState<ConfirmedOrderSnapshot | null>(() =>
    items.length === 0 ? loadConfirmedSnapshot() : null
  );
  const [step, setStep] = useState<number>(() => (confirmedSnapshot ? 6 : 1));
  const [draft, setDraft] = useState<CheckoutDraft>(() => {
    try {
      const saved = localStorage.getItem(checkoutConfig.draftStorageKey);
      return saved ? { ...DEFAULT_DRAFT, ...JSON.parse(saved) } : DEFAULT_DRAFT;
    } catch {
      return DEFAULT_DRAFT;
    }
  });
  const [scheduleMode, setScheduleMode] = useState<'asap' | 'scheduled'>(() =>
    draft.scheduledFor ? 'scheduled' : 'asap'
  );
  const [savedAddresses, setSavedAddresses] = useState<Address[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_ADDRESSES_KEY);
      return raw ? (JSON.parse(raw) as Address[]) : [];
    } catch {
      return [];
    }
  });
  const [saveAddressForFuture, setSaveAddressForFuture] = useState(true);
  const [cepLoading, setCepLoading] = useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [serverQuote, setServerQuote] = useState<ServerQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings>(DEFAULT_LOYALTY_SETTINGS);
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);
  const [redeemPointsInput, setRedeemPointsInput] = useState<number>(0);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => {
    const existing = localStorage.getItem(checkoutConfig.idempotencyStorageKey);
    if (existing) return existing;
    const fresh = createIdempotencyKey();
    localStorage.setItem(checkoutConfig.idempotencyStorageKey, fresh);
    return fresh;
  });

  // Se o cliente adicionou novos itens ao carrinho, inicia um novo checkout limpo
  useEffect(() => {
    if (items.length > 0 && confirmedSnapshot) {
      setConfirmedSnapshot(null);
      try {
        sessionStorage.removeItem(CONFIRMED_SNAPSHOT_KEY);
      } catch {
        // ignore
      }
      setStep(1);
    }
  }, [items.length, confirmedSnapshot]);

  // Assina combos, promoções e fidelidade ativos quando habilitados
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

  useEffect(() => {
    if (!loyaltyEnabled) {
      setLoyaltyAccount(null);
      setUseLoyaltyPoints(false);
      return;
    }
    const uSet = loyaltyService.subscribeLoyaltySettings(setLoyaltySettings);
    const uAcc = user?.emailVerified
      ? loyaltyService.subscribeUserAccount(user.uid, (acc) => {
          setLoyaltyAccount(acc);
          if (acc && redeemPointsInput === 0) {
            setRedeemPointsInput(acc.pointsBalance);
          }
        })
      : () => {};
    return () => {
      uSet();
      uAcc();
    };
  }, [loyaltyEnabled, user?.uid, user?.emailVerified]);

  // Força modo agendado quando loja fechada e agendamento habilitado
  useEffect(() => {
    if (!openStatus.isOpen && schedulingEnabled) {
      setScheduleMode('scheduled');
    } else if (!schedulingEnabled) {
      setScheduleMode('asap');
      if (draft.scheduledFor) {
        setDraft((prev) => ({ ...prev, scheduledFor: '' }));
      }
    }
  }, [openStatus.isOpen, schedulingEnabled, draft.scheduledFor]);

  // Mantém draft sincronizado com modalidades, zonas e formas de pagamento permitidas
  useEffect(() => {
    setDraft((prev) => {
      let nextMode = prev.deliveryMode;
      if (nextMode === 'delivery' && !settings.acceptDelivery && settings.acceptPickup) {
        nextMode = 'pickup';
      } else if (nextMode === 'pickup' && !settings.acceptPickup && settings.acceptDelivery) {
        nextMode = 'delivery';
      }

      const nextPayment = settings.paymentMethods.includes(prev.paymentMethod)
        ? prev.paymentMethod
        : (settings.paymentMethods[0] ?? prev.paymentMethod);

      let nextNeighborhood = prev.neighborhood;
      if (activeZones.length > 0) {
        const matched = activeZones.find(
          (z) => z.neighborhood.toLowerCase() === prev.neighborhood.trim().toLowerCase()
        );
        if (!matched) {
          nextNeighborhood = activeZones[0].neighborhood;
        }
      }

      if (
        nextMode === prev.deliveryMode &&
        nextPayment === prev.paymentMethod &&
        nextNeighborhood === prev.neighborhood
      ) {
        return prev;
      }

      return {
        ...prev,
        deliveryMode: nextMode,
        paymentMethod: nextPayment,
        neighborhood: nextNeighborhood,
      };
    });
  }, [settings.acceptDelivery, settings.acceptPickup, settings.paymentMethods, activeZones]);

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
        customerPhone: prev.customerPhone || (profile.phone ? formatPhoneBR(profile.phone) : ''),
      }));
      if (profile.addresses?.length > 0 && !draft.street) {
        const first = profile.addresses[0];
        setDraft((prev) => ({
          ...prev,
          street: first.street,
          number: first.number,
          complement: first.complement || '',
          neighborhood:
            activeZones.length === 0 ||
            activeZones.some((z) => z.neighborhood.toLowerCase() === first.neighborhood.toLowerCase())
              ? first.neighborhood
              : activeZones[0].neighborhood,
          city: first.city,
          zipCode: formatCepBR(first.zipCode),
          reference: first.reference || '',
        }));
      }
    });
  }, [user, activeZones, draft.street]);

  const availableSlots = useMemo(
    () => (schedulingEnabled ? generateAvailableSlots(settings, {}, new Date()) : []),
    [schedulingEnabled, settings]
  );

  const slotsByDay = useMemo(() => {
    const groups = new Map<string, typeof availableSlots>();
    for (const slot of availableSlots) {
      const existing = groups.get(slot.dateLabel) ?? [];
      existing.push(slot);
      groups.set(slot.dateLabel, existing);
    }
    return Array.from(groups.entries());
  }, [availableSlots]);

  const selectedZone = useMemo(
    () =>
      activeZones.find(
        (z) => z.neighborhood.toLowerCase() === draft.neighborhood.trim().toLowerCase()
      ),
    [activeZones, draft.neighborhood]
  );

  const liveEstimatedFee = useMemo(() => {
    if (draft.deliveryMode === 'pickup') return 0;
    return selectedZone ? selectedZone.fee : settings.deliveryFee;
  }, [draft.deliveryMode, selectedZone, settings.deliveryFee]);

  const liveEstimatedMinutes = useMemo(() => {
    if (draft.deliveryMode === 'pickup') return Math.max(15, settings.estimatedMinutes - 10);
    return selectedZone ? selectedZone.estimatedMinutes : settings.estimatedMinutes;
  }, [draft.deliveryMode, selectedZone, settings.estimatedMinutes]);

  const baseLiveTotals = useMemo(
    () => calculateCartTotals(items, draft.deliveryMode, liveEstimatedFee, appliedCoupon),
    [items, draft.deliveryMode, liveEstimatedFee, appliedCoupon]
  );

  const promoEval = useMemo(
    () =>
      promotionsEnabled
        ? evaluatePromotionsAndCombos({
            items,
            products,
            combos,
            promotions,
            subtotal: baseLiveTotals.subtotal,
            coupon: appliedCoupon,
          })
        : {
            comboDiscount: 0,
            promoDiscount: 0,
            couponDiscount: baseLiveTotals.discount,
            totalDiscount: baseLiveTotals.discount,
            appliedComboIds: [] as string[],
            appliedPromotionIds: [] as string[],
            appliedCouponCode: appliedCoupon?.code,
          },
    [promotionsEnabled, items, products, combos, promotions, baseLiveTotals.subtotal, baseLiveTotals.discount, appliedCoupon]
  );

  const effectiveRedeemPoints = useMemo(() => {
    if (!loyaltyEnabled || !loyaltySettings.enabled || !user?.emailVerified || !loyaltyAccount) {
      return 0;
    }
    if (!useLoyaltyPoints) return 0;
    return Math.min(loyaltyAccount.pointsBalance, Math.max(0, Math.floor(redeemPointsInput)));
  }, [loyaltyEnabled, loyaltySettings.enabled, user?.emailVerified, loyaltyAccount, useLoyaltyPoints, redeemPointsInput]);

  const loyaltyPreview = useMemo(() => {
    if (effectiveRedeemPoints <= 0 || !loyaltyAccount) {
      return { valid: true, pointsUsed: 0, discount: 0 };
    }
    const remaining = Math.max(0, Number((baseLiveTotals.subtotal - promoEval.totalDiscount).toFixed(2)));
    return calculatePointsRedemptionDiscount(
      effectiveRedeemPoints,
      loyaltyAccount.pointsBalance,
      remaining,
      loyaltySettings
    );
  }, [effectiveRedeemPoints, loyaltyAccount, baseLiveTotals.subtotal, promoEval.totalDiscount, loyaltySettings]);

  const liveTotals = useMemo(() => {
    const totalDiscount = Number(
      Math.min(baseLiveTotals.subtotal, promoEval.totalDiscount + loyaltyPreview.discount).toFixed(2)
    );
    const total = Number(
      Math.max(0, baseLiveTotals.subtotal - totalDiscount + baseLiveTotals.deliveryFee).toFixed(2)
    );
    return {
      subtotal: baseLiveTotals.subtotal,
      discount: totalDiscount,
      comboDiscount: promoEval.comboDiscount,
      promoDiscount: promoEval.promoDiscount,
      loyaltyDiscount: loyaltyPreview.discount,
      loyaltyPointsUsed: loyaltyPreview.pointsUsed,
      deliveryFee: baseLiveTotals.deliveryFee,
      total,
    };
  }, [baseLiveTotals, promoEval, loyaltyPreview]);

  const minZoneFee = useMemo(() => {
    if (activeZones.length === 0) return settings.deliveryFee;
    return Math.min(...activeZones.map((z) => z.fee));
  }, [activeZones, settings.deliveryFee]);

  const effectiveScheduledFor =
    schedulingEnabled && scheduleMode === 'scheduled' && draft.scheduledFor
      ? draft.scheduledFor
      : undefined;

  const loadServerQuote = async () => {
    setQuoteLoading(true);
    try {
      const quote = await ordersService.validateOrderOnServer({
        items,
        deliveryMode: draft.deliveryMode,
        neighborhood: draft.deliveryMode === 'delivery' ? draft.neighborhood : undefined,
        paymentMethod: draft.paymentMethod,
        couponCode: appliedCoupon?.code,
        scheduledFor: effectiveScheduledFor,
        userId: user?.emailVerified ? user.uid : undefined,
        loyaltyPointsToRedeem: loyaltyPreview.pointsUsed > 0 ? loyaltyPreview.pointsUsed : undefined,
      });
      setServerQuote(quote);
      return true;
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível avançar para revisão',
        description: err instanceof Error ? err.message : 'Verifique os dados e tente novamente.',
      });
      return false;
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleLookupCep = async () => {
    const digits = onlyDigits(draft.zipCode);
    if (digits.length !== 8) {
      showToast({ tone: 'error', title: 'Informe um CEP completo com 8 dígitos' });
      return;
    }
    setCepLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('CEP lookup unavailable');
      const data = (await res.json()) as {
        erro?: boolean;
        logradouro?: string;
        localidade?: string;
        uf?: string;
        bairro?: string;
      };
      if (data.erro) {
        showToast({ tone: 'info', title: 'CEP não localizado. Preencha o endereço manualmente.' });
        return;
      }
      setDraft((prev) => {
        const matchedZone = data.bairro
          ? activeZones.find((z) => z.neighborhood.toLowerCase() === data.bairro?.toLowerCase())
          : undefined;
        return {
          ...prev,
          street: data.logradouro || prev.street,
          city: data.localidade
            ? `${data.localidade}${data.uf ? ` - ${data.uf}` : ''}`
            : prev.city,
          neighborhood: matchedZone
            ? matchedZone.neighborhood
            : activeZones.length === 0 && data.bairro
              ? data.bairro
              : prev.neighborhood,
        };
      });
      showToast({ tone: 'success', title: 'Endereço preenchido pelo CEP' });
    } catch {
      showToast({
        tone: 'info',
        title: 'Consulta automática indisponível',
        description: 'Você pode preencher sua rua e cidade normalmente.',
      });
    } finally {
      window.clearTimeout(timer);
      setCepLoading(false);
    }
  };

  const handleRemoveSavedAddress = (id: string) => {
    const next = savedAddresses.filter((a) => a.id !== id);
    setSavedAddresses(next);
    try {
      localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      const phoneDigits = onlyDigits(draft.customerPhone);
      if (draft.customerName.trim().length < 2) {
        showToast({ tone: 'error', title: 'Informe seu nome completo' });
        return;
      }
      if (phoneDigits.length < 10) {
        showToast({
          tone: 'error',
          title: 'Informe um telefone / WhatsApp válido com DDD',
          description: 'Exemplo: (11) 99999-9999',
        });
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!openStatus.isOpen) {
        if (!schedulingEnabled) {
          showToast({
            tone: 'error',
            title: 'A pizzaria está fechada no momento',
            description: openStatus.reason,
          });
          return;
        }
        if (scheduleMode !== 'scheduled' || !draft.scheduledFor) {
          showToast({
            tone: 'error',
            title: 'Escolha um horário de agendamento',
            description: 'A loja está fechada agora. Selecione data e horário disponíveis.',
          });
          return;
        }
      }
      if (schedulingEnabled && scheduleMode === 'scheduled') {
        if (!draft.scheduledFor || new Date(draft.scheduledFor).getTime() <= Date.now()) {
          showToast({
            tone: 'error',
            title: 'Escolha um horário de agendamento válido',
            description: 'Selecione um dos horários disponíveis para prosseguir.',
          });
          return;
        }
      }
      setStep(draft.deliveryMode === 'pickup' ? 4 : 3);
      return;
    }

    if (step === 3) {
      if (draft.deliveryMode === 'delivery') {
        const cepDigits = onlyDigits(draft.zipCode);
        if (
          draft.street.trim().length < 3 ||
          draft.number.trim().length < 1 ||
          draft.neighborhood.trim().length < 2 ||
          draft.city.trim().length < 2 ||
          cepDigits.length < 8
        ) {
          showToast({
            tone: 'error',
            title: 'Preencha os dados completos do endereço',
            description: 'CEP (8 dígitos), rua, número, bairro e cidade são obrigatórios.',
          });
          return;
        }
      }
      setStep(4);
      return;
    }

    if (step === 4) {
      if (draft.paymentMethod === 'cash' && draft.changeFor.trim()) {
        const changeVal = Number(draft.changeFor.replace(',', '.'));
        if (Number.isNaN(changeVal) || changeVal < liveTotals.total) {
          showToast({
            tone: 'error',
            title: 'Valor para troco inválido',
            description: `Informe um valor igual ou maior que ${formatCurrency(liveTotals.total)}.`,
          });
          return;
        }
      }
      const ok = await loadServerQuote();
      if (ok) setStep(5);
    }
  };

  const handleBack = () => {
    if (step === 4 && draft.deliveryMode === 'pickup') {
      setStep(2);
      return;
    }
    setStep((s) => Math.max(1, s - 1));
  };

  const handleJumpToStep = (targetStep: number) => {
    if (step >= 6 || targetStep >= step || submitting) return;
    if (targetStep === 3 && draft.deliveryMode === 'pickup') {
      setStep(2);
      return;
    }
    setStep(targetStep);
  };

  const handleCopyText = async (text: string, successTitle: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({ tone: 'success', title: successTitle });
    } catch {
      showToast({ tone: 'info', title: 'Copie a informação manualmente' });
    }
  };

  const handleConfirmOrder = async () => {
    if (submitting || !serverQuote) return;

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
            zipCode: formatCepBR(draft.zipCode),
            reference: draft.reference.trim(),
          }
        : undefined;

    const parsedChange =
      draft.paymentMethod === 'cash' && draft.changeFor.trim()
        ? Number(draft.changeFor.replace(',', '.'))
        : undefined;

    if (parsedChange !== undefined && parsedChange > 0 && parsedChange < serverQuote.total) {
      showToast({
        tone: 'error',
        title: 'Troco menor que o total',
        description: `O total oficial é ${formatCurrency(serverQuote.total)}.`,
      });
      return;
    }

    const validation = customerCheckoutSchema.safeParse({
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      whatsappOptIn: draft.whatsappOptIn,
      deliveryMode: draft.deliveryMode,
      address: addressObj,
      paymentMethod: draft.paymentMethod,
      changeFor: parsedChange,
      couponCode: appliedCoupon?.code,
      scheduledFor: effectiveScheduledFor,
      notes: draft.notes,
    });

    if (!validation.success) {
      showToast({
        tone: 'error',
        title: 'Revise seus dados',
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
        whatsappOptIn: draft.whatsappOptIn,
        deliveryMode: draft.deliveryMode,
        address: addressObj,
        paymentMethod: draft.paymentMethod,
        changeFor: parsedChange,
        items,
        couponCode: appliedCoupon?.code,
        loyaltyPointsToRedeem:
          user?.emailVerified && loyaltyPreview.pointsUsed > 0
            ? loyaltyPreview.pointsUsed
            : undefined,
        scheduledFor: effectiveScheduledFor,
        notes: draft.notes,
        estimatedMinutes: serverQuote.estimatedMinutes ?? settings.estimatedMinutes,
      });

      if (addressObj && saveAddressForFuture) {
        const nextAddresses = [
          addressObj,
          ...savedAddresses.filter(
            (a) => a.street !== addressObj.street || a.number !== addressObj.number
          ),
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

      const snapshot: ConfirmedOrderSnapshot = {
        orderId: created.orderId,
        trackingCode: created.trackingCode,
        trackingToken: created.trackingToken,
        createdAt: new Date().toISOString(),
        estimatedMinutes: serverQuote.estimatedMinutes ?? settings.estimatedMinutes,
        customerName: draft.customerName.trim(),
        customerPhone: draft.customerPhone.trim(),
        deliveryMode: draft.deliveryMode,
        addressText:
          draft.deliveryMode === 'delivery' && addressObj
            ? `${addressObj.street}, ${addressObj.number}${addressObj.complement ? ` · ${addressObj.complement}` : ''} — ${addressObj.neighborhood}, ${addressObj.city}`
            : settings.address,
        pickupInstructions:
          draft.deliveryMode === 'pickup' ? settings.pickupInstructions : undefined,
        paymentMethod: draft.paymentMethod,
        changeFor: parsedChange,
        notes: draft.notes.trim() || undefined,
        scheduledFor: serverQuote.scheduledFor ?? effectiveScheduledFor,
        items: serverQuote.validatedItems,
        subtotal: serverQuote.subtotal,
        discount: serverQuote.discount,
        comboDiscount: serverQuote.comboDiscount,
        promoDiscount: serverQuote.promoDiscount,
        loyaltyDiscount: serverQuote.loyaltyDiscount,
        loyaltyPointsUsed: serverQuote.loyaltyPointsUsed,
        appliedCouponCode: serverQuote.appliedCouponCode,
        deliveryFee: serverQuote.deliveryFee,
        total: serverQuote.total,
      };

      try {
        sessionStorage.setItem(CONFIRMED_SNAPSHOT_KEY, JSON.stringify(snapshot));
      } catch {
        // ignore
      }

      clearCart();
      localStorage.removeItem(checkoutConfig.idempotencyStorageKey);
      const nextKey = createIdempotencyKey();
      localStorage.setItem(checkoutConfig.idempotencyStorageKey, nextKey);
      setIdempotencyKey(nextKey);

      setConfirmedSnapshot(snapshot);
      setStep(6);
      showToast({ tone: 'success', title: `Pedido ${created.trackingCode} registrado!` });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Falha ao confirmar pedido',
        description:
          err instanceof Error
            ? err.message
            : 'Seus itens continuam salvos. Tente novamente em instantes.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0 && !confirmedSnapshot) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title="Sua sacola está vazia"
          description="Adicione pizzas, combos ou bebidas no cardápio antes de finalizar seu pedido."
          actionLabel="Explorar cardápio"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  if (!confirmedSnapshot && !settings.acceptDelivery && !settings.acceptPickup) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title="Pedidos online pausados no momento"
          description="Nenhuma modalidade de entrega ou retirada está ativa agora. Tente novamente em breve."
          actionLabel="Voltar ao cardápio"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  if (!confirmedSnapshot && settings.paymentMethods.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title="Pagamentos temporariamente indisponíveis"
          description="Nenhuma forma de pagamento está habilitada no momento. Entre em contato com a pizzaria."
          actionLabel="Voltar ao cardápio"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  const displayTotals =
    step === 5 && serverQuote
      ? {
          subtotal: serverQuote.subtotal,
          discount: serverQuote.discount,
          comboDiscount: serverQuote.comboDiscount ?? 0,
          promoDiscount: serverQuote.promoDiscount ?? 0,
          loyaltyDiscount: serverQuote.loyaltyDiscount ?? 0,
          loyaltyPointsUsed: serverQuote.loyaltyPointsUsed ?? 0,
          deliveryFee: serverQuote.deliveryFee,
          total: serverQuote.total,
        }
      : liveTotals;

  const renderSummaryList = () => (
    <div className="space-y-4">
      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
        {items.map((item) => (
          <div key={item.itemKey} className="flex items-start justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-medium text-[#292524] dark:text-stone-100 leading-snug">
                {item.quantity}x{' '}
                {item.customization.flavorNames.length > 1
                  ? item.customization.flavorNames.join(' + ')
                  : item.productName}
              </p>
              <p className="text-[11px] text-[#78716C] truncate">
                {item.customization.sizeLabel}
                {item.customization.addons.length > 0
                  ? ` · +${item.customization.addons.reduce((a, b) => a + b.quantity, 0)} adic.`
                  : ''}
              </p>
            </div>
            <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-200 shrink-0">
              {formatCurrency(item.unitPrice * item.quantity)}
            </span>
          </div>
        ))}
      </div>

      <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-1.5 text-xs">
        <div className="flex justify-between text-[#78716C] dark:text-stone-400">
          <span>Produtos ({totalItemsCount})</span>
          <span className="font-mono-tabular">{formatCurrency(displayTotals.subtotal)}</span>
        </div>
        {displayTotals.discount > 0 && (
          <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
            <span>
              Descontos
              {appliedCoupon ? ` (${appliedCoupon.code})` : ''}
              {displayTotals.loyaltyPointsUsed > 0 ? ` · ${displayTotals.loyaltyPointsUsed} pts` : ''}
            </span>
            <span className="font-mono-tabular">-{formatCurrency(displayTotals.discount)}</span>
          </div>
        )}
        <div className="flex justify-between text-[#78716C] dark:text-stone-400">
          <span>{draft.deliveryMode === 'pickup' ? 'Retirada no balcão' : 'Entrega'}</span>
          <span className="font-mono-tabular">
            {draft.deliveryMode === 'pickup' ? 'Grátis' : formatCurrency(displayTotals.deliveryFee)}
          </span>
        </div>
        <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-2 border-t border-stone-200 dark:border-stone-800">
          <span>Total</span>
          <span className="font-mono-tabular">{formatCurrency(displayTotals.total)}</span>
        </div>
      </div>

      <p className="text-[11px] text-[#78716C] flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)] shrink-0" />
        Previsão estimada: ~{liveEstimatedMinutes} min
      </p>
    </div>
  );

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
            {step === 6 ? `Pedido Registrado · ${settings.storeName}` : `Finalizar Pedido · ${settings.storeName}`}
          </h1>
          <p className="text-sm text-[#78716C] mt-1">
            Etapa {step} de {checkoutConfig.steps.length} · {checkoutConfig.steps[step - 1]?.label}
          </p>
        </div>
        {step < 6 && (
          <Link
            to="/"
            className="text-sm font-medium text-[#78716C] hover:text-[var(--color-primary,#F97316)] transition-colors"
          >
            Voltar ao cardápio
          </Link>
        )}
      </div>

      {/* Aviso se a loja estiver fechada */}
      {step < 6 && !openStatus.isOpen && (
        <Alert
          tone="warning"
          title={`Loja fechada no momento (${openStatus.reason})`}
          description={
            schedulingEnabled
              ? 'Você pode continuar e agendar o horário do seu pedido na etapa de Entrega ou Retirada.'
              : 'Os pedidos imediatos voltam assim que a pizzaria abrir.'
          }
        />
      )}

      {/* Indicador linear de progresso */}
      <div className="grid grid-cols-6 gap-2">
        {checkoutConfig.steps.map((s) => {
          const isCompleted = s.id < step;
          const isCurrent = s.id === step;
          const clickable = step < 6 && isCompleted;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!clickable}
              onClick={() => handleJumpToStep(s.id)}
              className={`text-left space-y-1.5 ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  isCompleted || isCurrent
                    ? 'bg-[var(--color-primary,#F97316)]'
                    : 'bg-stone-200 dark:bg-stone-800'
                }`}
              />
              <span
                className={`hidden sm:block text-[11px] truncate ${
                  isCurrent
                    ? 'font-semibold text-[#292524] dark:text-stone-100'
                    : isCompleted
                      ? 'text-[var(--color-primary,#F97316)]'
                      : 'text-[#78716C]'
                }`}
              >
                {s.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Resumo colapsável no mobile (Etapas 1-5) */}
      {step < 6 && (
        <div className="lg:hidden rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[#292524] dark:text-stone-100 cursor-pointer"
          >
            <span>
              Resumo da sacola ({totalItemsCount} {totalItemsCount === 1 ? 'item' : 'itens'})
            </span>
            <span className="inline-flex items-center gap-2 font-mono-tabular">
              {formatCurrency(displayTotals.total)}
              {mobileSummaryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {mobileSummaryOpen && <div className="px-4 pb-4 pt-1">{renderSummaryList()}</div>}
        </div>
      )}

      <div className={step < 6 ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : ''}>
        <div className={step < 6 ? 'lg:col-span-8' : ''}>
          <Card padding="lg">
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step-1"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                      1. Identificação do Cliente
                    </h2>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Pedido direto e rápido — sem necessidade de criar senha ou cadastro.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Nome completo"
                      autoComplete="name"
                      value={draft.customerName}
                      onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                      placeholder="Como devemos chamar você?"
                    />
                    <Input
                      label="Telefone / WhatsApp"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={draft.customerPhone}
                      onChange={(e) =>
                        setDraft({ ...draft, customerPhone: formatPhoneBR(e.target.value) })
                      }
                      placeholder="(00) 90000-0000"
                      hint="Usado apenas se a cozinha precisar confirmar algo."
                    />
                    <label className="inline-flex items-start gap-2 text-xs text-[#78716C] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.whatsappOptIn}
                        onChange={(e) =>
                          setDraft({ ...draft, whatsappOptIn: e.target.checked })
                        }
                        className="mt-0.5 rounded border-stone-300 text-[var(--color-primary,#F97316)] focus:ring-[var(--color-primary,#F97316)]"
                      />
                      <span>
                        Quero receber atualizações do pedido no WhatsApp (confirmação, preparo
                        e entrega).
                      </span>
                    </label>
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step-2"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                      2. Entrega ou Retirada
                    </h2>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Escolha como prefere receber sua pizza quentinha.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {settings.acceptDelivery && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, deliveryMode: 'delivery' })}
                        className={`p-4 rounded-xl border text-left cursor-pointer transition-colors space-y-2 ${
                          draft.deliveryMode === 'delivery'
                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                            : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#292524] dark:text-stone-100">
                            <Truck className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                            Entrega no endereço
                          </span>
                          {draft.deliveryMode === 'delivery' && (
                            <Check className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          )}
                        </div>
                        <p className="text-xs text-[#78716C]">
                          Tempo médio ~{settings.estimatedMinutes} min · Taxas a partir de{' '}
                          <span className="font-mono-tabular font-semibold">
                            {formatCurrency(minZoneFee)}
                          </span>
                        </p>
                      </button>
                    )}

                    {settings.acceptPickup && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, deliveryMode: 'pickup' })}
                        className={`p-4 rounded-xl border text-left cursor-pointer transition-colors space-y-2 ${
                          draft.deliveryMode === 'pickup'
                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                            : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#292524] dark:text-stone-100">
                            <Store className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                            Retirada no balcão
                          </span>
                          {draft.deliveryMode === 'pickup' && (
                            <Check className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          )}
                        </div>
                        <p className="text-xs text-[#78716C]">
                          Sem taxa de entrega · {settings.address}
                        </p>
                      </button>
                    )}
                  </div>

                  {draft.deliveryMode === 'pickup' && settings.pickupInstructions && (
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)]/70 dark:bg-stone-900 p-3.5 text-xs text-[#292524] dark:text-stone-200 flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-[var(--color-primary,#F97316)] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Orientações para retirada</p>
                        <p className="text-[#78716C] dark:text-stone-400 mt-0.5">
                          {settings.pickupInstructions}
                        </p>
                      </div>
                    </div>
                  )}

                  {schedulingEnabled && (
                    <div className="pt-2 border-t border-stone-200/70 dark:border-stone-800 space-y-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                        <p className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                          Horário do pedido
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          disabled={!openStatus.isOpen}
                          onClick={() => {
                            setScheduleMode('asap');
                            setDraft({ ...draft, scheduledFor: '' });
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors ${
                            scheduleMode === 'asap' && openStatus.isOpen
                              ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30 cursor-pointer'
                              : openStatus.isOpen
                                ? 'border-stone-200 dark:border-stone-700 hover:border-stone-300 cursor-pointer'
                                : 'border-stone-200 dark:border-stone-800 opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                            Receber o mais rápido possível
                          </p>
                          <p className="text-[11px] text-[#78716C] mt-0.5">
                            {openStatus.isOpen
                              ? `Preparo imediato (~${liveEstimatedMinutes} min)`
                              : 'Indisponível enquanto a loja está fechada'}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setScheduleMode('scheduled');
                            if (!draft.scheduledFor && availableSlots[0]?.available) {
                              setDraft({ ...draft, scheduledFor: availableSlots[0].iso });
                            }
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            scheduleMode === 'scheduled'
                              ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                              : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                            Agendar horário
                          </p>
                          <p className="text-[11px] text-[#78716C] mt-0.5">
                            Escolha um horário disponível de funcionamento
                          </p>
                        </button>
                      </div>

                      {scheduleMode === 'scheduled' && (
                        <div className="space-y-3 rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 bg-stone-50/70 dark:bg-stone-900/40">
                          {slotsByDay.length === 0 ? (
                            <p className="text-xs text-[#78716C]">
                              Nenhum horário de agendamento disponível nos próximos dias.
                            </p>
                          ) : (
                            slotsByDay.map(([dayLabel, slots]) => (
                              <div key={dayLabel} className="space-y-1.5">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78716C]">
                                  {dayLabel}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {slots.slice(0, 12).map((slot) => {
                                    const active = draft.scheduledFor === slot.iso;
                                    return (
                                      <button
                                        key={slot.dateKey}
                                        type="button"
                                        disabled={!slot.available}
                                        onClick={() =>
                                          setDraft({ ...draft, scheduledFor: slot.iso })
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono-tabular transition-colors ${
                                          active
                                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-primary,#F97316)] text-white font-semibold cursor-pointer'
                                            : slot.available
                                              ? 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-200 hover:border-[var(--color-primary,#F97316)] cursor-pointer'
                                              : 'border-stone-200 dark:border-stone-800 opacity-40 cursor-not-allowed'
                                        }`}
                                      >
                                        {slot.timeLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step-3"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                      3. Endereço de Entrega
                    </h2>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Digite o CEP para agilizar ou preencha os campos manualmente.
                    </p>
                  </div>

                  {savedAddresses.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                        Endereços salvos
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {savedAddresses.map((addr) => {
                          const isSelected =
                            addr.street === draft.street &&
                            addr.number === draft.number &&
                            addr.neighborhood === draft.neighborhood;
                          return (
                            <div
                              key={addr.id}
                              className={`inline-flex items-center gap-1 rounded-lg border text-xs transition-colors ${
                                isSelected
                                  ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                                  : 'border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    street: addr.street,
                                    number: addr.number,
                                    complement: addr.complement || '',
                                    neighborhood:
                                      activeZones.length === 0 ||
                                      activeZones.some(
                                        (z) =>
                                          z.neighborhood.toLowerCase() ===
                                          addr.neighborhood.toLowerCase()
                                      )
                                        ? addr.neighborhood
                                        : activeZones[0].neighborhood,
                                    city: addr.city,
                                    zipCode: formatCepBR(addr.zipCode),
                                    reference: addr.reference || '',
                                  })
                                }
                                className="px-3 py-2 text-left cursor-pointer"
                              >
                                {addr.street}, {addr.number} — {addr.neighborhood}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSavedAddress(addr.id)}
                                className="p-2 text-[#78716C] hover:text-[#DC2626] cursor-pointer"
                                aria-label="Remover endereço salvo"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2 flex items-end gap-2">
                      <div className="flex-1">
                        <Input
                          label="CEP"
                          inputMode="numeric"
                          autoComplete="postal-code"
                          value={draft.zipCode}
                          onChange={(e) =>
                            setDraft({ ...draft, zipCode: formatCepBR(e.target.value) })
                          }
                          placeholder="00000-000"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        loading={cepLoading}
                        onClick={() => void handleLookupCep()}
                        className="mb-[1px]"
                      >
                        <Search className="w-3.5 h-3.5" />
                        Buscar CEP
                      </Button>
                    </div>

                    {activeZones.length > 0 ? (
                      <Select
                        label="Bairro atendido"
                        value={draft.neighborhood}
                        onChange={(e) => setDraft({ ...draft, neighborhood: e.target.value })}
                        options={activeZones.map((z) => ({
                          value: z.neighborhood,
                          label: `${z.neighborhood} · ${formatCurrency(z.fee)} (~${z.estimatedMinutes} min)`,
                        }))}
                      />
                    ) : (
                      <Input
                        label="Bairro"
                        value={draft.neighborhood}
                        onChange={(e) => setDraft({ ...draft, neighborhood: e.target.value })}
                        placeholder="Nome do bairro"
                      />
                    )}

                    <div className="sm:col-span-2">
                      <Input
                        label="Rua / Avenida"
                        autoComplete="street-address"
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
                      placeholder="Apto 34, Bloco B"
                    />
                    <Input
                      label="Cidade"
                      value={draft.city}
                      onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                      placeholder="Sua cidade"
                    />
                    <Input
                      label="Ponto de referência"
                      value={draft.reference}
                      onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
                      placeholder="Portão cinza, próximo à praça"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-[#78716C] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={saveAddressForFuture}
                      onChange={(e) => setSaveAddressForFuture(e.target.checked)}
                      className="rounded border-stone-300 text-[var(--color-primary,#F97316)] focus:ring-[var(--color-primary,#F97316)]"
                    />
                    Salvar este endereço para próximos pedidos neste dispositivo
                  </label>
                </motion.div>
              )}

              {step === 4 && (
                <motion.div
                  key="step-4"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                      4. Forma de Pagamento
                    </h2>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      Escolha como deseja pagar {draft.deliveryMode === 'pickup' ? 'na retirada' : 'no recebimento'}.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {settings.paymentMethods.includes('pix') && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, paymentMethod: 'pix' })}
                        className={`p-4 rounded-xl border text-left cursor-pointer transition-colors space-y-1.5 ${
                          draft.paymentMethod === 'pix'
                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                            : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <KeyRound className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          {draft.paymentMethod === 'pix' && (
                            <Check className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          )}
                        </div>
                        <p className="text-sm font-semibold">Pix</p>
                        <p className="text-xs text-[#78716C]">Chave Pix exibida ao confirmar</p>
                      </button>
                    )}

                    {settings.paymentMethods.includes('card_on_delivery') && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, paymentMethod: 'card_on_delivery' })}
                        className={`p-4 rounded-xl border text-left cursor-pointer transition-colors space-y-1.5 ${
                          draft.paymentMethod === 'card_on_delivery'
                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                            : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <CreditCard className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          {draft.paymentMethod === 'card_on_delivery' && (
                            <Check className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          )}
                        </div>
                        <p className="text-sm font-semibold">
                          {draft.deliveryMode === 'pickup' ? 'Cartão na retirada' : 'Cartão na entrega'}
                        </p>
                        <p className="text-xs text-[#78716C]">Débito ou crédito na maquininha</p>
                      </button>
                    )}

                    {settings.paymentMethods.includes('cash') && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, paymentMethod: 'cash' })}
                        className={`p-4 rounded-xl border text-left cursor-pointer transition-colors space-y-1.5 ${
                          draft.paymentMethod === 'cash'
                            ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/30'
                            : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Banknote className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          {draft.paymentMethod === 'cash' && (
                            <Check className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          )}
                        </div>
                        <p className="text-sm font-semibold">Dinheiro</p>
                        <p className="text-xs text-[#78716C]">Informe se precisa de troco</p>
                      </button>
                    )}
                  </div>

                  {draft.paymentMethod === 'pix' && (
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)]/70 dark:bg-stone-900 p-4 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                            Pagamento via Pix da pizzaria
                          </p>
                          <p className="text-xs font-mono-tabular text-[#78716C] break-all">
                            {settings.pixKey || 'A chave Pix será informada no atendimento.'}
                          </p>
                        </div>
                        {settings.pixKey && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleCopyText(settings.pixKey || '', 'Chave Pix copiada')
                            }
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copiar Pix
                          </Button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#78716C]">
                        Ao confirmar o pedido, você poderá copiar a chave novamente; a loja confirma o recebimento antes de aprovar.
                      </p>
                    </div>
                  )}

                  {draft.paymentMethod === 'cash' && (
                    <div className="space-y-2">
                      <div className="flex items-end gap-3">
                        <div className="flex-1">
                          <Input
                            label="Troco para quanto? (R$)"
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            value={draft.changeFor}
                            onChange={(e) => setDraft({ ...draft, changeFor: e.target.value })}
                            placeholder={`Ex.: ${Math.ceil(liveTotals.total / 10) * 10 || 100}`}
                            hint={`Total estimado: ${formatCurrency(liveTotals.total)}`}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="md"
                          onClick={() => setDraft({ ...draft, changeFor: '' })}
                        >
                          Sem troco
                        </Button>
                      </div>
                    </div>
                  )}

                  {loyaltyEnabled && loyaltySettings.enabled && (
                    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Award className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                          <span className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                            Programa de Fidelidade
                          </span>
                        </div>
                        {user?.emailVerified && loyaltyAccount && (
                          <span className="text-xs font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                            {loyaltyAccount.pointsBalance} pts disponíveis
                          </span>
                        )}
                      </div>

                      {!user?.emailVerified ? (
                        <p className="text-[11px] text-[#78716C]">
                          Pedidos com conta verificada acumulam{' '}
                          <span className="font-mono-tabular font-semibold">
                            {loyaltySettings.pointsPerReal} pt
                          </span>{' '}
                          a cada R$ 1,00 confirmado.
                        </p>
                      ) : !loyaltyAccount ||
                        loyaltyAccount.pointsBalance < loyaltySettings.minRedeemPoints ? (
                        <p className="text-[11px] text-[#78716C]">
                          Você precisa de no mínimo{' '}
                          <span className="font-mono-tabular font-semibold">
                            {loyaltySettings.minRedeemPoints} pts
                          </span>{' '}
                          para resgatar desconto neste pedido.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          <label className="inline-flex items-center gap-2 text-xs text-[#292524] dark:text-stone-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useLoyaltyPoints}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setUseLoyaltyPoints(checked);
                                if (checked && redeemPointsInput < loyaltySettings.minRedeemPoints) {
                                  setRedeemPointsInput(loyaltyAccount.pointsBalance);
                                }
                              }}
                              className="rounded border-stone-300 text-[var(--color-primary,#F97316)] focus:ring-[var(--color-primary,#F97316)]"
                            />
                            Resgatar pontos neste pedido (cada ponto vale{' '}
                            {formatCurrency(loyaltySettings.pointValueInReais)})
                          </label>
                          {useLoyaltyPoints && (
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              <input
                                type="number"
                                min={loyaltySettings.minRedeemPoints}
                                max={loyaltyAccount.pointsBalance}
                                value={redeemPointsInput}
                                onChange={(e) =>
                                  setRedeemPointsInput(
                                    Math.min(
                                      loyaltyAccount.pointsBalance,
                                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                                    )
                                  )
                                }
                                className="w-28 min-h-9 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs font-mono-tabular"
                              />
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                                Desconto estimado: -{formatCurrency(loyaltyPreview.discount)}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <Input
                    label="Observações gerais do pedido (opcional)"
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value.slice(0, 300) })}
                    placeholder="Ex.: interfone não funciona, ligar ao chegar"
                  />
                </motion.div>
              )}

              {step === 5 && serverQuote && (
                <motion.div
                  key="step-5"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-[#292524] dark:text-stone-100">
                        5. Revisão Oficial do Pedido
                      </h2>
                      <p className="text-xs text-[#78716C] mt-0.5">
                        Confira todos os dados antes de confirmar o envio para a cozinha.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-4 h-4" />
                      Valores validados no servidor
                    </span>
                  </div>

                  <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl">
                    {serverQuote.validatedItems.map((item, idx) => (
                      <div key={idx} className="p-3.5 flex items-start justify-between gap-3 text-sm">
                        <div className="space-y-0.5">
                          <p className="font-medium text-[#292524] dark:text-stone-100">
                            {item.quantity}x{' '}
                            {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                            {item.sizeLabel})
                          </p>
                          {item.addons.length > 0 && (
                            <p className="text-xs text-[#78716C]">
                              Adicionais: {item.addons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}
                            </p>
                          )}
                          {item.removedIngredients.length > 0 && (
                            <p className="text-xs text-[#78716C]">
                              Sem: {item.removedIngredients.join(', ')}
                            </p>
                          )}
                          {item.notes && (
                            <p className="text-xs text-[#78716C] italic">“{item.notes}”</p>
                          )}
                        </div>
                        <span className="font-mono-tabular font-semibold shrink-0">
                          {formatCurrency(item.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#78716C] dark:text-stone-400 bg-[var(--color-cream,#FFF7ED)]/70 dark:bg-stone-900/60 p-4 rounded-xl border border-stone-200/70 dark:border-stone-800">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-[#292524] dark:text-stone-100">
                          Cliente e {draft.deliveryMode === 'delivery' ? 'Entrega' : 'Retirada'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setStep(draft.deliveryMode === 'delivery' ? 3 : 2)}
                          className="text-[var(--color-primary,#F97316)] hover:underline cursor-pointer"
                        >
                          Alterar
                        </button>
                      </div>
                      <p className="text-[#292524] dark:text-stone-200 font-medium">
                        {draft.customerName} · {draft.customerPhone}
                      </p>
                      <p>
                        {draft.deliveryMode === 'delivery'
                          ? `${draft.street}, ${draft.number}${draft.complement ? ` · ${draft.complement}` : ''} — ${draft.neighborhood}, ${draft.city}`
                          : `Retirada no balcão (${settings.address})`}
                      </p>
                      {draft.scheduledFor && schedulingEnabled && (
                        <p className="font-medium text-[#292524] dark:text-stone-200">
                          Agendado para: {formatDateTime(draft.scheduledFor)}
                        </p>
                      )}
                      {draft.notes && <p className="italic">Obs.: {draft.notes}</p>}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-[#292524] dark:text-stone-100">
                          Pagamento e Totais
                        </p>
                        <button
                          type="button"
                          onClick={() => setStep(4)}
                          className="text-[var(--color-primary,#F97316)] hover:underline cursor-pointer"
                        >
                          Alterar
                        </button>
                      </div>
                      <p className="text-[#292524] dark:text-stone-200 font-medium">
                        {formatPaymentMethodLabel(draft.paymentMethod, draft.deliveryMode)}
                        {draft.paymentMethod === 'cash' && draft.changeFor
                          ? ` (troco para ${formatCurrency(Number(draft.changeFor))})`
                          : ''}
                      </p>
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between">
                          <span>Subtotal</span>
                          <span className="font-mono-tabular">
                            {formatCurrency(serverQuote.subtotal)}
                          </span>
                        </div>
                        {(serverQuote.comboDiscount ?? 0) > 0 && (
                          <div className="flex justify-between text-emerald-600">
                            <span>Desconto de combos</span>
                            <span className="font-mono-tabular">
                              -{formatCurrency(serverQuote.comboDiscount ?? 0)}
                            </span>
                          </div>
                        )}
                        {(serverQuote.promoDiscount ?? 0) > 0 && (
                          <div className="flex justify-between text-emerald-600">
                            <span>Promoções ativas</span>
                            <span className="font-mono-tabular">
                              -{formatCurrency(serverQuote.promoDiscount ?? 0)}
                            </span>
                          </div>
                        )}
                        {(serverQuote.loyaltyDiscount ?? 0) > 0 && (
                          <div className="flex justify-between text-emerald-600">
                            <span>Fidelidade ({serverQuote.loyaltyPointsUsed} pts)</span>
                            <span className="font-mono-tabular">
                              -{formatCurrency(serverQuote.loyaltyDiscount ?? 0)}
                            </span>
                          </div>
                        )}
                        {serverQuote.discount > 0 &&
                          (serverQuote.appliedCouponCode ||
                            ((serverQuote.comboDiscount ?? 0) === 0 &&
                              (serverQuote.promoDiscount ?? 0) === 0 &&
                              (serverQuote.loyaltyDiscount ?? 0) === 0)) && (
                            <div className="flex justify-between text-emerald-600">
                              <span>
                                Cupom{' '}
                                {serverQuote.appliedCouponCode
                                  ? `(${serverQuote.appliedCouponCode})`
                                  : ''}
                              </span>
                              <span className="font-mono-tabular">
                                -
                                {formatCurrency(
                                  Math.max(
                                    0,
                                    serverQuote.discount -
                                      (serverQuote.comboDiscount ?? 0) -
                                      (serverQuote.promoDiscount ?? 0) -
                                      (serverQuote.loyaltyDiscount ?? 0)
                                  )
                                )}
                              </span>
                            </div>
                          )}
                        <div className="flex justify-between">
                          <span>Taxa de entrega</span>
                          <span className="font-mono-tabular">
                            {draft.deliveryMode === 'pickup'
                              ? 'Grátis'
                              : formatCurrency(serverQuote.deliveryFee)}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-1.5 border-t border-stone-200 dark:border-stone-800">
                          <span>Total oficial</span>
                          <span className="font-mono-tabular">
                            {formatCurrency(serverQuote.total)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 6 && confirmedSnapshot && (
                <motion.div
                  key="step-6"
                  variants={stepPanelVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="py-4 space-y-6"
                >
                  {/* Cabeçalho celebratório */}
                  <div className="relative text-center space-y-3 py-2">
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35 }}
                      className="flex items-center justify-center gap-6 pointer-events-none"
                      aria-hidden="true"
                    >
                      <span className="w-2 h-2 rounded-full bg-[var(--color-primary,#F97316)] opacity-70" />
                      <Sparkles className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                      <span className="w-2 h-2 rounded-full bg-[var(--color-secondary,#DC4938)] opacity-70" />
                    </motion.div>

                    <motion.div
                      variants={celebrationBadgeVariants}
                      initial="initial"
                      animate="animate"
                      className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center"
                    >
                      <CheckCircle2 className="w-9 h-9" />
                    </motion.div>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Pedido recebido · Aguardando confirmação da loja
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
                        Tudo certo com o seu pedido!
                      </h2>
                      <p className="text-sm text-[#78716C] dark:text-stone-400">
                        Registrado em {formatDateTime(confirmedSnapshot.createdAt)} · Previsão ~
                        {confirmedSnapshot.estimatedMinutes} min
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                      <span className="text-xs text-[#78716C]">Código do pedido</span>
                      <span className="font-mono-tabular text-base font-bold text-[#292524] dark:text-stone-100">
                        {confirmedSnapshot.trackingCode}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            confirmedSnapshot.trackingCode,
                            'Código do pedido copiado'
                          )
                        }
                        className="p-1 text-[#78716C] hover:text-[var(--color-primary,#F97316)] cursor-pointer"
                        aria-label="Copiar código do pedido"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Instrução honesta de Pix quando aplicável */}
                  {confirmedSnapshot.paymentMethod === 'pix' && (
                    <div className="max-w-xl mx-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)]/70 dark:bg-stone-900 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                          Pix · Aguardando pagamento e conferência da loja
                        </p>
                        <span className="font-mono-tabular text-xs font-bold text-[#292524] dark:text-stone-100">
                          {formatCurrency(confirmedSnapshot.total)}
                        </span>
                      </div>
                      {settings.pixKey ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <p className="text-xs font-mono-tabular text-[#78716C] break-all">
                            {settings.pixKey}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleCopyText(settings.pixKey || '', 'Chave Pix copiada')
                            }
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copiar chave Pix
                          </Button>
                        </div>
                      ) : (
                        <p className="text-xs text-[#78716C]">
                          Entre em contato pelo WhatsApp {settings.whatsapp} caso precise confirmar a chave Pix.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Resumo completo do comprovante */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5">
                    <div className="space-y-2">
                      <p className="font-semibold text-[#292524] dark:text-stone-100">
                        Dados de Atendimento
                      </p>
                      <p className="text-[#292524] dark:text-stone-200">
                        {confirmedSnapshot.customerName} · {confirmedSnapshot.customerPhone}
                      </p>
                      <p className="text-[#78716C] dark:text-stone-400">
                        {confirmedSnapshot.deliveryMode === 'delivery'
                          ? `Entrega: ${confirmedSnapshot.addressText}`
                          : `Retirada no balcão: ${confirmedSnapshot.addressText}`}
                      </p>
                      {confirmedSnapshot.pickupInstructions && (
                        <p className="text-[#78716C]">{confirmedSnapshot.pickupInstructions}</p>
                      )}
                      {confirmedSnapshot.scheduledFor && (
                        <p className="font-medium text-[#292524] dark:text-stone-200">
                          Agendado para {formatDateTime(confirmedSnapshot.scheduledFor)}
                        </p>
                      )}
                      <p className="text-[#292524] dark:text-stone-200 font-medium pt-1">
                        Pagamento:{' '}
                        {formatPaymentMethodLabel(
                          confirmedSnapshot.paymentMethod,
                          confirmedSnapshot.deliveryMode
                        )}
                        {confirmedSnapshot.paymentMethod === 'cash' && confirmedSnapshot.changeFor
                          ? ` (troco para ${formatCurrency(confirmedSnapshot.changeFor)})`
                          : ''}
                      </p>
                      {confirmedSnapshot.notes && (
                        <p className="text-[#78716C] italic">Obs.: {confirmedSnapshot.notes}</p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="font-semibold text-[#292524] dark:text-stone-100">
                        Itens e Valores Confirmados
                      </p>
                      <div className="space-y-1.5">
                        {confirmedSnapshot.items.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex justify-between gap-2 text-[#292524] dark:text-stone-200"
                          >
                            <span>
                              {item.quantity}x{' '}
                              {item.flavors.length > 1
                                ? item.flavors.join(' + ')
                                : item.productName}{' '}
                              ({item.sizeLabel})
                            </span>
                            <span className="font-mono-tabular shrink-0">
                              {formatCurrency(item.lineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1 text-[#78716C]">
                        <div className="flex justify-between">
                          <span>Subtotal</span>
                          <span className="font-mono-tabular">
                            {formatCurrency(confirmedSnapshot.subtotal)}
                          </span>
                        </div>
                        {confirmedSnapshot.discount > 0 && (
                          <div className="flex justify-between text-emerald-600">
                            <span>
                              Descontos
                              {confirmedSnapshot.appliedCouponCode
                                ? ` (${confirmedSnapshot.appliedCouponCode})`
                                : ''}
                              {(confirmedSnapshot.loyaltyPointsUsed ?? 0) > 0
                                ? ` · ${confirmedSnapshot.loyaltyPointsUsed} pts`
                                : ''}
                            </span>
                            <span className="font-mono-tabular">
                              -{formatCurrency(confirmedSnapshot.discount)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span>Entrega</span>
                          <span className="font-mono-tabular">
                            {confirmedSnapshot.deliveryMode === 'pickup'
                              ? 'Grátis'
                              : formatCurrency(confirmedSnapshot.deliveryFee)}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-1 border-t border-stone-200 dark:border-stone-800">
                          <span>Total</span>
                          <span className="font-mono-tabular">
                            {formatCurrency(confirmedSnapshot.total)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Ações principais */}
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <Link to={`/rastrear/${confirmedSnapshot.trackingToken}`}>
                      <Button size="lg">
                        Acompanhar pedido em tempo real
                        <ArrowRight className="w-4 h-4" />
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() =>
                        void handleCopyText(
                          `${window.location.origin}/rastrear/${confirmedSnapshot.trackingToken}`,
                          'Link de acompanhamento copiado'
                        )
                      }
                    >
                      <Copy className="w-4 h-4" />
                      Copiar link de rastreio
                    </Button>
                    <Button
                      variant="ghost"
                      size="lg"
                      onClick={() => {
                        try {
                          sessionStorage.removeItem(CONFIRMED_SNAPSHOT_KEY);
                        } catch {
                          // ignore
                        }
                        setConfirmedSnapshot(null);
                        navigate('/');
                      }}
                    >
                      Fazer novo pedido
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Barra de navegação entre etapas */}
            {step < 6 && (
              <div className="mt-8 pt-5 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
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
                  <motion.div
                    whileTap={{ scale: 0.98 }}
                    transition={popSpringTransition}
                  >
                    <Button
                      onClick={() => void handleConfirmOrder()}
                      loading={submitting}
                      disabled={submitting}
                      size="lg"
                    >
                      CONFIRMAR PEDIDO
                    </Button>
                  </motion.div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Resumo persistente no Desktop (Etapas 1-5) */}
        {step < 6 && (
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
            <Card padding="md" className="space-y-4">
              <h3 className="text-sm font-semibold text-[#292524] dark:text-stone-100 pb-2 border-b border-stone-100 dark:border-stone-800">
                Resumo do Pedido
              </h3>
              {renderSummaryList()}
            </Card>
          </aside>
        )}
      </div>
    </motion.div>
  );
}
