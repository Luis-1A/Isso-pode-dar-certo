import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  Globe,
  History,
  Image as ImageIcon,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import {
  settingsService,
  toFirestoreSettingsPayload,
} from '../../services/settings/settingsService';
import { productsService } from '../../services/products/productsService';
import { storageService } from '../../services/storage/storageService';
import { businessConfig } from '../../config/business';
import {
  APPROVED_PRIMARY_COLORS,
  APPROVED_SECONDARY_COLORS,
  CUSTOMIZATION_LIMITS,
  DEFAULT_HOME_PAGE_CONFIG,
  SITE_ASSET_PRESETS,
  SITE_THEME_PRESETS,
} from '../../config/siteCustomization';
import { formatFirestoreErrorMessage } from '../../core/errors/firestoreError';
import {
  normalizeSections,
  normalizeStoreSettings,
  validateSiteCustomizationForPublish,
} from '../../schemas/siteCustomization';
import { createId, formatCurrency, slugify } from '../../utils/formatters';
import { StorefrontView } from '../storefront/StorefrontPage';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Alert, ConfirmationDialog, Tabs } from '../../components/ui/Feedback';
import type {
  AuditLog,
  Category,
  DeliveryZone,
  HomePageConfig,
  PaymentMethod,
  Product,
  SiteDraftRecord,
  SiteThemeId,
  SiteVersionRecord,
  StoreSettings,
} from '../../types/domain';

type CustomizerTab =
  | 'identidade'
  | 'inicio'
  | 'aparencia'
  | 'funcionamento'
  | 'cardapio'
  | 'versoes';

function getTabForValidationField(field: string): { tab: CustomizerTab; label: string } {
  if (field.startsWith('homePage')) {
    return { tab: 'inicio', label: 'Página inicial' };
  }
  if (
    field === 'primaryColor' ||
    field === 'secondaryColor' ||
    field === 'themeId' ||
    field === 'cardStyle' ||
    field === 'heroLayout' ||
    field === 'heroImageUrl' ||
    field === 'storyImageUrl'
  ) {
    return { tab: 'aparencia', label: 'Aparência' };
  }
  if (
    field.startsWith('deliveryZones') ||
    field.startsWith('openingHours') ||
    field.startsWith('schedulingConfig') ||
    field.startsWith('printingConfig') ||
    field.startsWith('inventoryConfig') ||
    field === 'minOrderValue' ||
    field === 'deliveryFee' ||
    field === 'estimatedMinutes' ||
    field === 'isOpenOverride' ||
    field === 'acceptPickup' ||
    field === 'acceptDelivery' ||
    field === 'pickupInstructions' ||
    field === 'serviceMessage' ||
    field === 'operatingNotice' ||
    field === 'paymentMethods'
  ) {
    return { tab: 'funcionamento', label: 'Funcionamento' };
  }
  return { tab: 'identidade', label: 'Identidade' };
}

function ImagePickerRow({
  label,
  value,
  defaultValue,
  presets,
  onChange,
  onUpload,
  uploading,
}: {
  label: string;
  value: string;
  defaultValue: string;
  presets: ReadonlyArray<{ label: string; url: string }>;
  onChange: (nextUrl: string) => void;
  onUpload: (file: File) => void;
  uploading: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const presetMatch = presets.some((p) => p.url === value) ? value : '__custom__';

  return (
    <div className="space-y-3 rounded-xl border border-[#E7E5E4] dark:border-stone-800 p-4 bg-[#F7F8FA]/60 dark:bg-stone-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#292524] dark:text-stone-200">{label}</span>
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUpload(file);
              e.target.value = '';
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5" />
            Enviar imagem
          </Button>
          {value !== defaultValue && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChange(defaultValue)}
            >
              Restaurar padrão
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-start">
        <div className="w-16 h-16 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center overflow-hidden shrink-0">
          {value ? (
            <img
              src={value}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-5 h-5 text-[#78716C]" />
          )}
        </div>
        <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Galeria segura"
            value={presetMatch}
            onChange={(e) => {
              if (e.target.value !== '__custom__') onChange(e.target.value);
            }}
            options={[
              ...presets.map((p) => ({ value: p.url, label: p.label })),
              { value: '__custom__', label: 'URL externa / enviada' },
            ]}
          />
          <Input
            label="Caminho local (/images/...) ou HTTPS"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="/images/..."
          />
        </div>
      </div>
    </div>
  );
}

export function AdminSiteCustomizerPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings, categories, products, loadingCatalog, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<CustomizerTab>('identidade');
  const [draftRecord, setDraftRecord] = useState<SiteDraftRecord | null>(null);
  const [versions, setVersions] = useState<SiteVersionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [form, setFormState] = useState<StoreSettings>(() =>
    normalizeStoreSettings(settings, businessConfig)
  );
  const dirtyRef = useRef(false);
  const hydratedDraftRef = useRef(false);
  const latestSettingsRef = useRef(settings);
  latestSettingsRef.current = settings;

  const setForm: React.Dispatch<React.SetStateAction<StoreSettings>> = (updater) => {
    dirtyRef.current = true;
    setFormState(updater);
    setValidationErrors((prev) => (prev.length > 0 ? [] : prev));
  };

  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<SiteVersionRecord | null>(null);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<
    Array<{ field: string; message: string }>
  >([]);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Menu inline editing helpers
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [savingCatalogAction, setSavingCatalogAction] = useState(false);

  useEffect(() => {
    const unsubDraft = settingsService.subscribeDraft((d) => {
      setDraftRecord(d);
      if (!hydratedDraftRef.current) {
        if (d && d.status === 'draft') {
          setFormState(normalizeStoreSettings(d.settings, businessConfig));
        } else {
          setFormState(normalizeStoreSettings(latestSettingsRef.current, businessConfig));
        }
        hydratedDraftRef.current = true;
      }
    });
    const unsubVersions = settingsService.subscribeVersions(setVersions);
    const unsubLogs = settingsService.subscribeAuditLogs(setAuditLogs);

    return () => {
      unsubDraft();
      unsubVersions();
      unsubLogs();
    };
  }, []);

  useEffect(() => {
    if (!dirtyRef.current && draftRecord?.status !== 'draft') {
      setFormState(normalizeStoreSettings(settings, businessConfig));
    }
  }, [settings, draftRecord?.status]);

  // Preserve raw user input while typing (never run trim/sanitize on every keystroke)
  const home: HomePageConfig = useMemo(() => {
    const current = form.homePage;
    return {
      heroKicker: current?.heroKicker ?? DEFAULT_HOME_PAGE_CONFIG.heroKicker,
      heroTitle: current?.heroTitle ?? DEFAULT_HOME_PAGE_CONFIG.heroTitle,
      heroSubtitle: current?.heroSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.heroSubtitle,
      primaryCtaLabel: current?.primaryCtaLabel ?? DEFAULT_HOME_PAGE_CONFIG.primaryCtaLabel,
      secondaryCtaLabel:
        current?.secondaryCtaLabel ?? DEFAULT_HOME_PAGE_CONFIG.secondaryCtaLabel,
      promoBannerEnabled:
        current?.promoBannerEnabled ?? DEFAULT_HOME_PAGE_CONFIG.promoBannerEnabled,
      promoBannerText: current?.promoBannerText ?? DEFAULT_HOME_PAGE_CONFIG.promoBannerText,
      noticeEnabled: current?.noticeEnabled ?? DEFAULT_HOME_PAGE_CONFIG.noticeEnabled,
      noticeText: current?.noticeText ?? DEFAULT_HOME_PAGE_CONFIG.noticeText,
      featuredTitle: current?.featuredTitle ?? DEFAULT_HOME_PAGE_CONFIG.featuredTitle,
      featuredSubtitle: current?.featuredSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.featuredSubtitle,
      menuTitle: current?.menuTitle ?? DEFAULT_HOME_PAGE_CONFIG.menuTitle,
      menuSubtitle: current?.menuSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.menuSubtitle,
      storyTitle: current?.storyTitle ?? DEFAULT_HOME_PAGE_CONFIG.storyTitle,
      storyText: current?.storyText ?? DEFAULT_HOME_PAGE_CONFIG.storyText,
      sections: normalizeSections(current?.sections),
    };
  }, [form.homePage]);

  const hasLocalDiffFromLive = useMemo(() => {
    return (
      JSON.stringify(toFirestoreSettingsPayload(form)) !==
      JSON.stringify(toFirestoreSettingsPayload(settings))
    );
  }, [form, settings]);

  const hasPendingDraft = hasLocalDiffFromLive || draftRecord?.status === 'draft';

  const updateHome = (patch: Partial<HomePageConfig>) => {
    setForm((prev) => ({
      ...prev,
      homePage: {
        ...DEFAULT_HOME_PAGE_CONFIG,
        ...(prev.homePage ?? {}),
        ...patch,
      },
    }));
  };

  const handleUploadAsset = async (
    field: 'logoUrl' | 'faviconUrl' | 'heroImageUrl' | 'storyImageUrl',
    file: File
  ) => {
    setUploadingField(field);
    try {
      const url = await storageService.uploadAdminImage(file, 'site-assets');
      setForm((prev) => ({ ...prev, [field]: url }));
      showToast({ tone: 'success', title: 'Imagem enviada com segurança' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Falha no envio da imagem',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!user?.email) return;
    const localValidation = validateSiteCustomizationForPublish(form, businessConfig);
    if (!localValidation.valid) {
      setValidationErrors(localValidation.errors);
      showToast({
        tone: 'error',
        title: 'Revise os campos antes de salvar',
        description: localValidation.errors[0]?.message,
      });
      return;
    }

    setValidationErrors([]);
    setSavingDraft(true);
    try {
      const saved = await settingsService.saveDraft(
        form,
        { uid: user.uid, email: user.email },
        'Alterações salvas via Central de Personalização'
      );
      dirtyRef.current = false;
      setFormState(saved);
      showToast({
        tone: 'success',
        title: 'Rascunho salvo com segurança',
        description: 'O site público só mudará quando você clicar em Publicar.',
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível salvar o rascunho',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleOpenPublishDialog = () => {
    const localValidation = validateSiteCustomizationForPublish(form, businessConfig);
    if (!localValidation.valid) {
      setValidationErrors(localValidation.errors);
      showToast({
        tone: 'error',
        title: 'Ajuste os dados antes de publicar',
        description: localValidation.errors[0]?.message,
      });
      return;
    }
    setValidationErrors([]);
    setConfirmPublish(true);
  };

  const handleConfirmPublish = async () => {
    if (!user?.email) return;
    setPublishing(true);
    try {
      const res = await settingsService.publishSiteCustomization({
        settings: form,
        expectedBaseVersion: Math.max(1, Number(settings.publishedVersion ?? 1)),
        actor: { uid: user.uid, email: user.email },
      });
      dirtyRef.current = false;
      setFormState(res.publishedSettings);
      setConfirmPublish(false);
      showToast({
        tone: 'success',
        title: `Versão v${res.versionNumber} publicada no site`,
      });
    } catch (err) {
      setConfirmPublish(false);
      showToast({
        tone: 'error',
        title: 'Publicação bloqueada',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmDiscard = async () => {
    if (!user?.email) return;
    setDiscarding(true);
    try {
      await settingsService.discardDraft(settings, { uid: user.uid, email: user.email });
      dirtyRef.current = false;
      setFormState(normalizeStoreSettings(settings, businessConfig));
      setValidationErrors([]);
      setConfirmDiscard(false);
      showToast({ tone: 'info', title: 'Rascunho descartado' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao descartar rascunho',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setDiscarding(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!user?.email || !restoreTarget) return;
    setRestoringVersion(true);
    try {
      const res = await settingsService.restoreVersion(
        restoreTarget,
        Math.max(1, Number(settings.publishedVersion ?? 1)),
        { uid: user.uid, email: user.email }
      );
      dirtyRef.current = false;
      setFormState(res.publishedSettings);
      setRestoreTarget(null);
      showToast({
        tone: 'success',
        title: `Versão v${restoreTarget.versionNumber} restaurada como v${res.versionNumber}`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível restaurar a versão',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setRestoringVersion(false);
    }
  };

  const handleApplyThemePreset = (themeId: SiteThemeId) => {
    const preset = SITE_THEME_PRESETS.find((t) => t.id === themeId);
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      themeId: preset.id,
      primaryColor: preset.primaryColor,
      secondaryColor: preset.secondaryColor,
    }));
  };

  const handleMoveSection = (index: number, direction: -1 | 1) => {
    const ordered = normalizeSections(home.sections);
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const swapped = [...ordered];
    const [moved] = swapped.splice(index, 1);
    swapped.splice(target, 0, moved);
    updateHome({
      sections: swapped.map((s, idx) => ({ ...s, order: idx })),
    });
  };

  const handleTogglePaymentMethod = (method: PaymentMethod) => {
    const exists = form.paymentMethods.includes(method);
    const next = exists
      ? form.paymentMethods.filter((m) => m !== method)
      : [...form.paymentMethods, method];
    if (next.length === 0) {
      showToast({
        tone: 'info',
        title: 'Mantenha pelo menos uma forma de pagamento ativa',
      });
      return;
    }
    setForm((prev) => ({ ...prev, paymentMethods: next }));
  };

  const handleAddDeliveryZone = () => {
    if (form.deliveryZones.length >= CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES) {
      showToast({
        tone: 'info',
        title: `Limite de ${CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES} regiões atingido`,
      });
      return;
    }
    const nextZone: DeliveryZone = {
      id: `zone-${Date.now().toString(36)}`,
      neighborhood: '',
      fee: form.deliveryFee,
      estimatedMinutes: form.estimatedMinutes,
      active: true,
    };
    setForm((prev) => ({
      ...prev,
      deliveryZones: [...prev.deliveryZones, nextZone],
    }));
  };

  const handleMoveCategory = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= categories.length) return;
    const ordered = [...categories];
    const [item] = ordered.splice(idx, 1);
    ordered.splice(target, 0, item);
    setSavingCatalogAction(true);
    try {
      await productsService.reorderCategories(ordered);
    } finally {
      setSavingCatalogAction(false);
    }
  };

  const handleToggleCategoryActive = async (cat: Category) => {
    setSavingCatalogAction(true);
    try {
      await productsService.updateCategory({ ...cat, active: !cat.active });
    } finally {
      setSavingCatalogAction(false);
    }
  };

  const handleSaveCategoryName = async (cat: Category) => {
    const name = editingCategoryName.trim();
    if (name.length < 2) return;
    setSavingCatalogAction(true);
    try {
      await productsService.updateCategory({
        ...cat,
        name,
        slug: slugify(name),
      });
      setEditingCategoryId(null);
      showToast({ tone: 'success', title: 'Categoria atualizada' });
    } finally {
      setSavingCatalogAction(false);
    }
  };

  const handleMoveProduct = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= products.length) return;
    const ordered = [...products];
    const [item] = ordered.splice(idx, 1);
    ordered.splice(target, 0, item);
    setSavingCatalogAction(true);
    try {
      await productsService.reorderProducts(ordered);
    } finally {
      setSavingCatalogAction(false);
    }
  };

  const handleToggleProductAvailability = async (prod: Product) => {
    setSavingCatalogAction(true);
    try {
      await productsService.saveProduct({ ...prod, available: !prod.available }, false);
    } finally {
      setSavingCatalogAction(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Cabeçalho calmo + ações seguras de rascunho/publicação */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              Personalizar meu site
            </h1>
            <Badge tone={hasPendingDraft ? 'warning' : 'success'}>
              {hasPendingDraft
                ? 'Alterações em rascunho'
                : `Publicado · v${settings.publishedVersion ?? 1}`}
            </Badge>
          </div>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Ajuste visual, textos e regras comerciais com pré-visualização segura. Regras financeiras e segurança permanecem protegidas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="w-4 h-4" />
            Visualizar alterações
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={savingDraft}
            onClick={() => void handleSaveDraft()}
          >
            <Save className="w-4 h-4" />
            Salvar rascunho
          </Button>
          {hasPendingDraft && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDiscard(true)}
            >
              <RotateCcw className="w-4 h-4" />
              Descartar
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            loading={publishing}
            onClick={handleOpenPublishDialog}
          >
            <Globe className="w-4 h-4" />
            Publicar no site
          </Button>
        </div>
      </div>

      {validationErrors.length > 0 && (() => {
        const firstTab = getTabForValidationField(validationErrors[0].field);
        const descriptionText = validationErrors
          .map((e) => {
            const target = getTabForValidationField(e.field);
            return target.tab !== activeTab ? `[${target.label}] ${e.message}` : e.message;
          })
          .join(' · ');
        return (
          <Alert
            tone="danger"
            title="Verifique os seguintes ajustes antes de salvar ou publicar"
            description={descriptionText}
            action={
              firstTab.tab !== activeTab ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab(firstTab.tab)}
                >
                  Ir para {firstTab.label}
                </Button>
              ) : undefined
            }
          />
        );
      })()}

      <Tabs
        items={[
          { id: 'identidade', label: 'Identidade' },
          { id: 'inicio', label: 'Página inicial' },
          { id: 'aparencia', label: 'Aparência' },
          { id: 'funcionamento', label: 'Funcionamento' },
          { id: 'cardapio', label: 'Cardápio' },
          { id: 'versoes', label: 'Versões e Auditoria' },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as CustomizerTab)}
      />

      {/* 1. IDENTIDADE */}
      {activeTab === 'identidade' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Marca e informações públicas
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome da pizzaria"
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              />
              <Input
                label="Slogan / Frase curta"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
              <Input
                label="E-mail de contato comercial"
                type="email"
                value={form.contactEmail ?? ''}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                placeholder="contato@suapizzaria.com.br"
              />
              <Input
                label="Instagram"
                value={form.instagramHandle ?? ''}
                onChange={(e) => setForm({ ...form, instagramHandle: e.target.value })}
                placeholder="@pizzasuas"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
              <ImagePickerRow
                label="Logotipo da loja"
                value={form.logoUrl ?? ''}
                defaultValue="/images/pizzaSuasIcon.svg"
                presets={SITE_ASSET_PRESETS.logos}
                uploading={uploadingField === 'logoUrl'}
                onChange={(nextUrl) => setForm((prev) => ({ ...prev, logoUrl: nextUrl }))}
                onUpload={(file) => void handleUploadAsset('logoUrl', file)}
              />
              <ImagePickerRow
                label="Ícone do navegador (Favicon)"
                value={form.faviconUrl ?? ''}
                defaultValue="/images/pizzaSuasIcon.svg"
                presets={SITE_ASSET_PRESETS.logos}
                uploading={uploadingField === 'faviconUrl'}
                onChange={(nextUrl) => setForm((prev) => ({ ...prev, faviconUrl: nextUrl }))}
                onUpload={(file) => void handleUploadAsset('faviconUrl', file)}
              />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Contato, endereço e Pix
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Telefone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                label="WhatsApp"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              />
              <Input
                label="Endereço"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
              <Input
                label="Referência / Região de atendimento"
                value={form.locationNote ?? ''}
                onChange={(e) => setForm({ ...form, locationNote: e.target.value })}
                placeholder="Ex.: Entrega na região central e bairros vizinhos"
              />
              <div className="sm:col-span-2">
                <Input
                  label="Chave Pix para recebimentos"
                  value={form.pixKey ?? ''}
                  onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
                  placeholder="Informe a chave Pix da loja"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#292524] dark:text-stone-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(form.isDemoData)}
                onChange={(e) => setForm({ ...form, isDemoData: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              <span>Ambiente de demonstração ativo (permite testar pedidos sem chave Pix real)</span>
            </label>
          </div>
        </Card>
      )}

      {/* 2. PÁGINA INICIAL */}
      {activeTab === 'inicio' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Faixas superiores e avisos aos clientes
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#E7E5E4] dark:border-stone-800 p-4 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                    Exibir faixa promocional no topo
                  </span>
                  <input
                    type="checkbox"
                    checked={home.promoBannerEnabled}
                    onChange={(e) => updateHome({ promoBannerEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#F97316]"
                  />
                </label>
                <Input
                  label="Texto da faixa promocional"
                  value={home.promoBannerText}
                  onChange={(e) => updateHome({ promoBannerText: e.target.value })}
                  placeholder="Ex.: Cupom SUAS10 com 10% OFF hoje"
                />
              </div>

              <div className="rounded-xl border border-[#E7E5E4] dark:border-stone-800 p-4 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                    Exibir aviso importante aos clientes
                  </span>
                  <input
                    type="checkbox"
                    checked={home.noticeEnabled}
                    onChange={(e) => updateHome({ noticeEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#F97316]"
                  />
                </label>
                <Input
                  label="Texto do aviso"
                  value={home.noticeText}
                  onChange={(e) => updateHome({ noticeText: e.target.value })}
                  placeholder="Ex.: Hoje entregas até 23h30"
                />
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Bloco principal de abertura
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Destaque acima do título"
                value={home.heroKicker}
                onChange={(e) => updateHome({ heroKicker: e.target.value })}
              />
              <Input
                label="Título principal"
                value={home.heroTitle}
                onChange={(e) => updateHome({ heroTitle: e.target.value })}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="Subtítulo de apoio"
                  rows={2}
                  value={home.heroSubtitle}
                  onChange={(e) => updateHome({ heroSubtitle: e.target.value })}
                />
              </div>
              <Input
                label="Texto do botão principal"
                value={home.primaryCtaLabel}
                onChange={(e) => updateHome({ primaryCtaLabel: e.target.value })}
              />
              <Input
                label="Texto do botão secundário"
                value={home.secondaryCtaLabel}
                onChange={(e) => updateHome({ secondaryCtaLabel: e.target.value })}
              />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Textos das seções do site
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Título da seção Destaques"
                value={home.featuredTitle}
                onChange={(e) => updateHome({ featuredTitle: e.target.value })}
              />
              <Input
                label="Subtítulo dos Destaques"
                value={home.featuredSubtitle}
                onChange={(e) => updateHome({ featuredSubtitle: e.target.value })}
              />
              <Input
                label="Título do Cardápio"
                value={home.menuTitle}
                onChange={(e) => updateHome({ menuTitle: e.target.value })}
              />
              <Input
                label="Subtítulo do Cardápio"
                value={home.menuSubtitle}
                onChange={(e) => updateHome({ menuSubtitle: e.target.value })}
              />
              <Input
                label="Título da seção Sobre & Horários"
                value={home.storyTitle}
                onChange={(e) => updateHome({ storyTitle: e.target.value })}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="História / descrição da pizzaria"
                  rows={2}
                  value={home.storyText}
                  onChange={(e) => updateHome({ storyText: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Ordem e visibilidade das seções
              </h2>
              <p className="text-xs text-[#78716C] mt-0.5">
                Reorganize os blocos da página inicial. O cardápio completo permanece sempre ativo.
              </p>
            </div>
            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-xl border border-[#E7E5E4] dark:border-stone-800">
              {normalizeSections(home.sections).map((sec, idx, arr) => (
                <div
                  key={sec.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-stone-900 first:rounded-t-xl last:rounded-b-xl"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono-tabular text-[#78716C] w-5">
                      {idx + 1}.
                    </span>
                    <span className="text-sm font-medium text-[#292524] dark:text-stone-100 truncate">
                      {sec.label}
                    </span>
                    {sec.id === 'menu' && (
                      <Badge tone="neutral">Obrigatória</Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#78716C] cursor-pointer mr-1">
                      <input
                        type="checkbox"
                        checked={sec.id === 'menu' ? true : sec.visible}
                        disabled={sec.id === 'menu'}
                        onChange={(e) => {
                          const next = arr.map((item) =>
                            item.id === sec.id ? { ...item, visible: e.target.checked } : item
                          );
                          updateHome({ sections: next });
                        }}
                        className="w-4 h-4 accent-[#F97316]"
                      />
                      Visível
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() => handleMoveSection(idx, -1)}
                      aria-label={`Mover ${sec.label} para cima`}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === arr.length - 1}
                      onClick={() => handleMoveSection(idx, 1)}
                      aria-label={`Mover ${sec.label} para baixo`}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* 3. APARÊNCIA */}
      {activeTab === 'aparencia' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Tema visual aprovado
              </h2>
              <p className="text-xs text-[#78716C] mt-0.5">
                Escolha um estilo pronto com contraste verificado para leitura confortável.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SITE_THEME_PRESETS.map((preset) => {
                const selected = (form.themeId ?? 'forno_classico') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyThemePreset(preset.id)}
                    className={`text-left rounded-xl border p-4 transition-all cursor-pointer space-y-2.5 ${
                      selected
                        ? 'border-[#F97316] bg-orange-50/40 dark:bg-orange-950/20'
                        : 'border-[#E7E5E4] dark:border-stone-800 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                        {preset.name}
                      </span>
                      {selected && <Check className="w-4 h-4 text-[#F97316]" />}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-5 h-5 rounded-md border border-black/10"
                        style={{ backgroundColor: preset.primaryColor }}
                      />
                      <span
                        className="w-5 h-5 rounded-md border border-black/10"
                        style={{ backgroundColor: preset.secondaryColor }}
                      />
                      <span
                        className="w-5 h-5 rounded-md border border-black/10"
                        style={{ backgroundColor: preset.heroBackground }}
                      />
                    </div>
                    <p className="text-xs text-[#78716C] leading-relaxed">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100 flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#F97316]" />
              Paleta segura da marca
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#78716C]">Cor principal dos botões</p>
                <div className="flex flex-wrap gap-2">
                  {APPROVED_PRIMARY_COLORS.map((swatch) => {
                    const active = form.primaryColor.toUpperCase() === swatch.hex.toUpperCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, primaryColor: swatch.hex }))}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-[#292524] dark:border-white bg-white dark:bg-stone-900 font-semibold'
                            : 'border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-black/10"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        {swatch.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#78716C]">Cor secundária / faixa</p>
                <div className="flex flex-wrap gap-2">
                  {APPROVED_SECONDARY_COLORS.map((swatch) => {
                    const active = form.secondaryColor.toUpperCase() === swatch.hex.toUpperCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, secondaryColor: swatch.hex }))
                        }
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-[#292524] dark:border-white bg-white dark:bg-stone-900 font-semibold'
                            : 'border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-black/10"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        {swatch.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <Select
                label="Disposição da capa inicial"
                value={form.heroLayout ?? 'split'}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    heroLayout: e.target.value as 'split' | 'centered',
                  }))
                }
                options={[
                  { value: 'split', label: 'Duas colunas (texto + foto)' },
                  { value: 'centered', label: 'Centralizada com banner largo' },
                ]}
              />
              <Select
                label="Formato dos cartões do cardápio"
                value={form.cardStyle ?? 'vertical'}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    cardStyle: e.target.value as 'vertical' | 'horizontal',
                  }))
                }
                options={[
                  { value: 'vertical', label: 'Grade vertical com foto grande' },
                  { value: 'horizontal', label: 'Lista compacta horizontal' },
                ]}
              />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Imagens da página inicial
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ImagePickerRow
                label="Imagem de capa principal"
                value={form.heroImageUrl ?? ''}
                defaultValue=""
                presets={SITE_ASSET_PRESETS.banners}
                uploading={uploadingField === 'heroImageUrl'}
                onChange={(nextUrl) => setForm((prev) => ({ ...prev, heroImageUrl: nextUrl }))}
                onUpload={(file) => void handleUploadAsset('heroImageUrl', file)}
              />
              <ImagePickerRow
                label="Foto da seção Sobre / Tradição"
                value={form.storyImageUrl ?? ''}
                defaultValue=""
                presets={SITE_ASSET_PRESETS.story}
                uploading={uploadingField === 'storyImageUrl'}
                onChange={(nextUrl) => setForm((prev) => ({ ...prev, storyImageUrl: nextUrl }))}
                onUpload={(file) => void handleUploadAsset('storyImageUrl', file)}
              />
            </div>
          </div>
        </Card>
      )}

      {/* 4. FUNCIONAMENTO */}
      {activeTab === 'funcionamento' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Atendimento e modalidades
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Status atual da loja"
                value={form.isOpenOverride}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    isOpenOverride: e.target.value as 'auto' | 'open' | 'closed',
                  }))
                }
                options={[
                  { value: 'auto', label: 'Automático pelos horários' },
                  { value: 'open', label: 'Aberta agora' },
                  { value: 'closed', label: 'Fechada agora' },
                ]}
              />
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E7E5E4] dark:border-stone-800 cursor-pointer self-end min-h-10">
                <span className="text-sm font-medium">Aceitar entrega</span>
                <input
                  type="checkbox"
                  checked={form.acceptDelivery}
                  onChange={(e) => setForm({ ...form, acceptDelivery: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E7E5E4] dark:border-stone-800 cursor-pointer self-end min-h-10">
                <span className="text-sm font-medium">Aceitar retirada</span>
                <input
                  type="checkbox"
                  checked={form.acceptPickup}
                  onChange={(e) => setForm({ ...form, acceptPickup: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label={`Pedido mínimo (R$ 0 a ${CUSTOMIZATION_LIMITS.MIN_ORDER_MAX})`}
                type="number"
                step="0.5"
                min={0}
                max={CUSTOMIZATION_LIMITS.MIN_ORDER_MAX}
                value={form.minOrderValue}
                onChange={(e) => setForm({ ...form, minOrderValue: Number(e.target.value) })}
              />
              <Input
                label={`Taxa padrão (R$ 0 a ${CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX})`}
                type="number"
                step="0.5"
                min={0}
                max={CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX}
                value={form.deliveryFee}
                onChange={(e) => setForm({ ...form, deliveryFee: Number(e.target.value) })}
              />
              <Input
                label={`Tempo estimado (${CUSTOMIZATION_LIMITS.ESTIMATED_MIN}–${CUSTOMIZATION_LIMITS.ESTIMATED_MAX} min)`}
                type="number"
                min={CUSTOMIZATION_LIMITS.ESTIMATED_MIN}
                max={CUSTOMIZATION_LIMITS.ESTIMATED_MAX}
                value={form.estimatedMinutes}
                onChange={(e) => setForm({ ...form, estimatedMinutes: Number(e.target.value) })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Instrução para retirada no balcão"
                value={form.pickupInstructions ?? ''}
                onChange={(e) => setForm({ ...form, pickupInstructions: e.target.value })}
              />
              <Input
                label="Mensagem de atendimento (Hero)"
                value={form.serviceMessage ?? ''}
                onChange={(e) => setForm({ ...form, serviceMessage: e.target.value })}
              />
              <Input
                label="Aviso operacional rápido"
                value={form.operatingNotice ?? ''}
                onChange={(e) => setForm({ ...form, operatingNotice: e.target.value })}
                placeholder="Ex.: Chuva forte — prazo +10 min"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#78716C]">Formas de pagamento aceitas</p>
              <div className="flex flex-wrap gap-3">
                {(
                  [
                    { id: 'pix', label: 'Pix' },
                    { id: 'card_on_delivery', label: 'Cartão na entrega' },
                    { id: 'cash', label: 'Dinheiro' },
                  ] as const
                ).map((pm) => (
                  <label
                    key={pm.id}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E7E5E4] dark:border-stone-800 text-sm cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.paymentMethods.includes(pm.id)}
                      onChange={() => handleTogglePaymentMethod(pm.id)}
                      className="w-4 h-4 accent-[#F97316]"
                    />
                    {pm.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Regiões e taxas de entrega ({form.deliveryZones.length}/{CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES})
              </h2>
              <Button type="button" size="sm" variant="outline" onClick={handleAddDeliveryZone}>
                <Plus className="w-3.5 h-3.5" />
                Adicionar região
              </Button>
            </div>

            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-xl border border-[#E7E5E4] dark:border-stone-800">
              {form.deliveryZones.map((zone, idx) => (
                <div
                  key={zone.id}
                  className="p-3 grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_auto] gap-3 items-end"
                >
                  <Input
                    label="Bairro / Região"
                    value={zone.neighborhood}
                    placeholder="Ex.: Centro"
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        deliveryZones: prev.deliveryZones.map((item, i) =>
                          i === idx ? { ...item, neighborhood: e.target.value } : item
                        ),
                      }))
                    }
                  />
                  <Input
                    label="Taxa (R$)"
                    type="number"
                    step="0.5"
                    min={0}
                    max={CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX}
                    value={Number.isFinite(zone.fee) ? zone.fee : 0}
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : Number(e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        deliveryZones: prev.deliveryZones.map((item, i) =>
                          i === idx
                            ? { ...item, fee: Number.isFinite(val) ? val : 0 }
                            : item
                        ),
                      }));
                    }}
                  />
                  <Input
                    label="Prazo (min)"
                    type="number"
                    min={CUSTOMIZATION_LIMITS.ESTIMATED_MIN}
                    max={CUSTOMIZATION_LIMITS.ESTIMATED_MAX}
                    value={Number.isFinite(zone.estimatedMinutes) ? zone.estimatedMinutes : CUSTOMIZATION_LIMITS.ESTIMATED_MIN}
                    onChange={(e) => {
                      const val =
                        e.target.value === ''
                          ? CUSTOMIZATION_LIMITS.ESTIMATED_MIN
                          : Number(e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        deliveryZones: prev.deliveryZones.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                estimatedMinutes: Number.isFinite(val)
                                  ? val
                                  : CUSTOMIZATION_LIMITS.ESTIMATED_MIN,
                              }
                            : item
                        ),
                      }));
                    }}
                  />
                  <div className="flex items-center justify-between sm:justify-end gap-2 pb-1">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#78716C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={zone.active}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            deliveryZones: prev.deliveryZones.map((item, i) =>
                              i === idx ? { ...item, active: e.target.checked } : item
                            ),
                          }))
                        }
                        className="w-4 h-4 accent-[#F97316]"
                      />
                      Ativo
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          deliveryZones: prev.deliveryZones.filter((_, i) => i !== idx),
                        }))
                      }
                      aria-label={`Remover ${zone.neighborhood || 'região'}`}
                    >
                      <Trash2 className="w-4 h-4 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Horários da semana
            </h2>
            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
              {form.openingHours.map((oh, idx) => (
                <div
                  key={oh.dayOfWeek}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between sm:justify-start gap-4 min-w-[180px]">
                    <span className="text-sm font-medium">{oh.label}</span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#78716C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!oh.closed}
                        onChange={(e) => {
                          const next = [...form.openingHours];
                          next[idx] = { ...oh, closed: !e.target.checked };
                          setForm({ ...form, openingHours: next });
                        }}
                        className="w-4 h-4 accent-[#F97316]"
                      />
                      {oh.closed ? 'Fechado' : 'Aberto'}
                    </label>
                  </div>
                  {!oh.closed ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={oh.openTime}
                        onChange={(e) => {
                          const next = [...form.openingHours];
                          next[idx] = { ...oh, openTime: e.target.value };
                          setForm({ ...form, openingHours: next });
                        }}
                        className="min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-sm font-mono-tabular"
                      />
                      <span className="text-xs text-[#78716C]">até</span>
                      <input
                        type="time"
                        value={oh.closeTime}
                        onChange={(e) => {
                          const next = [...form.openingHours];
                          next[idx] = { ...oh, closeTime: e.target.value };
                          setForm({ ...form, openingHours: next });
                        }}
                        className="min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-sm font-mono-tabular"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-[#78716C]">Fechado</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* 5. CARDÁPIO */}
      {activeTab === 'cardapio' && (
        <div className="space-y-6">
          <Alert
            tone="info"
            title="Proteção de pedidos históricos"
            description="Alterar nomes, imagens, categorias, ordem ou preços do cardápio atualiza apenas novos pedidos. Pedidos já feitos mantêm o valor e os itens originais salvos."
          />

          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                  Categorias do cardápio ({categories.length})
                </h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const name = newCategoryName.trim();
                    if (name.length < 2) return;
                    setSavingCatalogAction(true);
                    try {
                      await productsService.createCategory({
                        id: createId('cat'),
                        name,
                        slug: slugify(name),
                        order: categories.length + 1,
                        active: true,
                      });
                      setNewCategoryName('');
                      showToast({ tone: 'success', title: `Categoria "${name}" criada` });
                    } finally {
                      setSavingCatalogAction(false);
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Nova categoria..."
                    className="min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs"
                  />
                  <Button type="submit" size="sm" variant="outline" disabled={savingCatalogAction}>
                    Adicionar
                  </Button>
                </form>
              </div>

              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-xl border border-[#E7E5E4] dark:border-stone-800">
                {categories.map((cat, idx) => (
                  <div
                    key={cat.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    {editingCategoryId === cat.id ? (
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <input
                          value={editingCategoryName}
                          onChange={(e) => setEditingCategoryName(e.target.value)}
                          className="flex-1 min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3 text-sm"
                        />
                        <Button
                          size="sm"
                          onClick={() => void handleSaveCategoryName(cat)}
                          disabled={savingCatalogAction}
                        >
                          Salvar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingCategoryId(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-mono-tabular text-[#78716C] w-5">
                          {idx + 1}.
                        </span>
                        <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                          {cat.name}
                        </span>
                        <Badge tone={cat.active ? 'success' : 'neutral'}>
                          {cat.active ? 'Visível' : 'Oculta'}
                        </Badge>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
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
                        disabled={savingCatalogAction}
                        onClick={() => void handleToggleCategoryActive(cat)}
                      >
                        {cat.active ? 'Ocultar' : 'Exibir'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0 || savingCatalogAction}
                        onClick={() => void handleMoveCategory(idx, -1)}
                        aria-label={`Subir categoria ${cat.name}`}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === categories.length - 1 || savingCatalogAction}
                        onClick={() => void handleMoveCategory(idx, 1)}
                        aria-label={`Descer categoria ${cat.name}`}
                      >
                        <ArrowDown className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                    Ordem e disponibilidade dos produtos ({products.length})
                  </h2>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Reordene os itens da vitrine ou abra o editor completo para alterar fotos, adicionais e preços.
                  </p>
                </div>
                <Button size="sm" onClick={() => navigate('/admin/produtos')}>
                  Abrir editor completo do cardápio
                </Button>
              </div>

              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-xl border border-[#E7E5E4] dark:border-stone-800">
                {products.map((prod, idx) => (
                  <div
                    key={prod.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-lg object-cover border border-[#E7E5E4] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#292524] dark:text-stone-100 truncate">
                          {prod.name}
                        </p>
                        <p className="text-xs text-[#78716C] font-mono-tabular">
                          A partir de {formatCurrency(prod.sizes[0]?.price ?? prod.basePrice)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Badge tone={prod.available ? 'success' : 'warning'}>
                        {prod.available ? 'Disponível' : 'Pausado'}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={savingCatalogAction}
                        onClick={() => void handleToggleProductAvailability(prod)}
                      >
                        {prod.available ? 'Pausar' : 'Ativar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0 || savingCatalogAction}
                        onClick={() => void handleMoveProduct(idx, -1)}
                        aria-label={`Subir ${prod.name}`}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === products.length - 1 || savingCatalogAction}
                        onClick={() => void handleMoveProduct(idx, 1)}
                        aria-label={`Descer ${prod.name}`}
                      >
                        <ArrowDown className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* 6. VERSÕES E AUDITORIA */}
      {activeTab === 'versoes' && (
        <div className="space-y-6">
          <Card className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#292524] dark:text-stone-100">
              <ShieldCheck className="w-4 h-4 text-[#F97316]" />
              Backup, versionamento e proteção de integridade
            </div>
            <p className="text-xs text-[#78716C] dark:text-stone-400 leading-relaxed">
              Cada publicação grava automaticamente um snapshot imutável antes de atualizar o site ao vivo. Para recuperação completa do banco em desastre, consulte o procedimento de exportação do Firestore em{' '}
              <code className="font-mono-tabular text-[#292524] dark:text-stone-200">
                docs/architecture/backup-and-recovery.md
              </code>
              .
            </p>
          </Card>

          <Card padding="none" className="overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center gap-2">
              <History className="w-4 h-4 text-[#F97316]" />
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Versões publicadas ({versions.length})
              </h2>
            </div>

            {versions.length === 0 ? (
              <div className="p-6 text-sm text-[#78716C]">
                Nenhuma versão registrada ainda. Ao publicar suas primeiras alterações, a versão aparecerá aqui para restauração imediata.
              </div>
            ) : (
              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {versions.map((ver) => {
                  const isCurrent = ver.versionNumber === (settings.publishedVersion ?? 1);
                  return (
                    <div
                      key={ver.id}
                      className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold font-mono-tabular text-[#292524] dark:text-stone-100">
                            v{ver.versionNumber}
                          </span>
                          <span className="text-sm font-medium text-[#292524] dark:text-stone-200">
                            {ver.label}
                          </span>
                          {isCurrent && <Badge tone="success">No ar agora</Badge>}
                          {ver.restoredFromVersionId && <Badge tone="info">Restauração</Badge>}
                        </div>
                        <p className="text-xs text-[#78716C]">
                          Publicado por {ver.publishedByEmail}
                          {ver.publishedAt
                            ? ` em ${new Date(ver.publishedAt).toLocaleString('pt-BR')}`
                            : ''}
                        </p>
                      </div>

                      {!isCurrent && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRestoreTarget(ver)}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restaurar esta versão
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card padding="none" className="overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#E7E5E4] dark:border-stone-800">
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Registro recente de auditoria ({auditLogs.length})
              </h2>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-6 text-sm text-[#78716C]">Nenhum evento registrado ainda.</div>
            ) : (
              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-4 sm:px-6 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#292524] dark:text-stone-100">
                        {log.summary}
                      </span>
                      <span className="text-[#78716C] font-mono-tabular">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString('pt-BR') : ''}
                      </span>
                    </div>
                    <p className="text-[#78716C]">
                      Ação: <code className="font-mono-tabular">{log.action}</code> · Autor:{' '}
                      {log.actorEmail ?? log.actorUid}
                    </p>
                    {(log.previousValue || log.newValue) && (
                      <p className="text-[#78716C]">
                        Antes: {log.previousValue ?? '—'} → Depois: {log.newValue ?? '—'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Modal de Pré-visualização Segura */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Pré-visualização do site"
        subtitle="Simulação fiel das alterações antes de publicar aos clientes"
        maxWidthClass="max-w-6xl"
      >
        <div className="p-4 sm:p-5 space-y-4 bg-[#F7F8FA] dark:bg-stone-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={previewDevice === 'desktop' ? 'primary' : 'outline'}
                onClick={() => setPreviewDevice('desktop')}
              >
                <Monitor className="w-4 h-4" />
                Computador
              </Button>
              <Button
                size="sm"
                variant={previewDevice === 'mobile' ? 'primary' : 'outline'}
                onClick={() => setPreviewDevice('mobile')}
              >
                <Smartphone className="w-4 h-4" />
                Celular
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setPreviewOpen(false)}>
                Voltar à edição
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setPreviewOpen(false);
                  handleOpenPublishDialog();
                }}
              >
                <Globe className="w-4 h-4" />
                Publicar alterações
              </Button>
            </div>
          </div>

          <div
            className={`mx-auto rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-950 overflow-hidden shadow-sm transition-all ${
              previewDevice === 'mobile' ? 'max-w-[390px]' : 'w-full'
            }`}
          >
            <StorefrontView
              settings={form}
              categories={categories}
              products={products}
              loadingCatalog={loadingCatalog}
              promotionsEnabled={isModuleActive('promotions')}
              previewMode
            />
          </div>
        </div>
      </Modal>

      <ConfirmationDialog
        open={confirmPublish}
        title="Publicar alterações no site"
        description={`As alterações serão validadas no servidor e publicadas ao vivo para os clientes (nova versão v${(settings.publishedVersion ?? 1) + 1}). A versão atual ficará salva no histórico caso deseje restaurar.`}
        confirmLabel="Confirmar e publicar"
        loading={publishing}
        onCancel={() => setConfirmPublish(false)}
        onConfirm={() => void handleConfirmPublish()}
      />

      <ConfirmationDialog
        open={confirmDiscard}
        title="Descartar alterações não publicadas"
        description="Todas as modificações em rascunho voltarão para o conteúdo que está publicado no site neste momento."
        confirmLabel="Descartar rascunho"
        danger
        loading={discarding}
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => void handleConfirmDiscard()}
      />

      <ConfirmationDialog
        open={Boolean(restoreTarget)}
        title={`Restaurar versão v${restoreTarget?.versionNumber ?? ''}`}
        description={`O site voltará ao estado salvo na versão "${restoreTarget?.label ?? ''}", registrando uma nova publicação no histórico.`}
        confirmLabel="Restaurar versão"
        loading={restoringVersion}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
