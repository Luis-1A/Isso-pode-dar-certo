import { useEffect, useRef, useState } from 'react';
import { Bell, Lock, Plus, Save, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { formatFirestoreErrorMessage } from '../../core/errors/firestoreError';
import { settingsService } from '../../services/settings/settingsService';
import {
  orderAlertService,
  type OrderAlertState,
} from '../../services/notifications/orderAlertService';
import { ORDER_ALERT_AUDIO } from '../../config/TOC';
import { businessConfig } from '../../config/business';
import {
  APPROVED_PRIMARY_COLORS,
  APPROVED_SECONDARY_COLORS,
  DEFAULT_INVENTORY_CONFIG,
  DEFAULT_PRINTING_CONFIG,
  DEFAULT_SCHEDULING_CONFIG,
} from '../../config/siteCustomization';
import { MODULE_CATALOG } from '../../core/modules/registry';
import type { FeaturesConfig } from '../../config/features';
import type { DeliveryZone, StoreSettings } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Alert, Tabs } from '../../components/ui/Feedback';

type SettingsTab = 'identidade' | 'operacao' | 'alarme' | 'aparencia' | 'seguranca';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const { settings, features, moduleDiagnostics, setLocalFeaturePreview } = useStore();
  const { showToast } = useToast();

  const [form, setFormState] = useState<StoreSettings>(settings);
  const dirtyRef = useRef(false);
  const setForm: React.Dispatch<React.SetStateAction<StoreSettings>> = (updater) => {
    dirtyRef.current = true;
    setFormState(updater);
  };
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>('identidade');
  const [alertState, setAlertState] = useState<OrderAlertState>(() =>
    orderAlertService.getState()
  );

  useEffect(() => {
    if (!dirtyRef.current) {
      setFormState(settings);
    }
  }, [settings]);

  useEffect(() => {
    const unsub = orderAlertService.subscribe(setAlertState);
    void orderAlertService.verifyAudioFile();
    return () => unsub();
  }, []);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const nextToSave: StoreSettings = {
        ...form,
        featureFlags: { ...features, ...(form.featureFlags ?? {}) },
      };
      await settingsService.saveStoreSettings(nextToSave, user.uid);
      dirtyRef.current = false;
      showToast({ tone: 'success', title: 'Configurações salvas no Firestore' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar configurações',
        description: formatFirestoreErrorMessage(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFeatureFlag = (flagKey: keyof FeaturesConfig, checked: boolean) => {
    setLocalFeaturePreview(flagKey, checked);
    setForm((prev) => ({
      ...prev,
      featureFlags: {
        ...features,
        ...(prev.featureFlags ?? {}),
        [flagKey]: checked,
      },
    }));
  };

  const handleApplyPizzaSuasPreset = () => {
    setForm({
      ...businessConfig,
      deliveryZones: form.deliveryZones.length > 0 ? form.deliveryZones : businessConfig.deliveryZones,
      openingHours: form.openingHours.length > 0 ? form.openingHours : businessConfig.openingHours,
    });
    showToast({
      tone: 'info',
      title: 'Padrões PIZZA SUAS carregados no formulário',
      description: 'Clique em "Salvar configurações" para gravar no Firestore.',
    });
  };

  const handleAddDeliveryZone = () => {
    const nextZone: DeliveryZone = {
      id: `zone-${Date.now()}`,
      neighborhood: '',
      fee: Number.isFinite(form.deliveryFee) ? form.deliveryFee : 0,
      estimatedMinutes: Number.isFinite(form.estimatedMinutes) ? form.estimatedMinutes : 40,
      active: true,
    };
    setForm((prev) => ({
      ...prev,
      deliveryZones: [...prev.deliveryZones, nextZone],
    }));
  };

  const handleUpdateDeliveryZone = (idx: number, patch: Partial<DeliveryZone>) => {
    setForm((prev) => ({
      ...prev,
      deliveryZones: prev.deliveryZones.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveDeliveryZone = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      deliveryZones: prev.deliveryZones.filter((_, i) => i !== idx),
    }));
  };

  const handleTestAudio = async () => {
    const ok = await orderAlertService.testPlay();
    if (!ok) {
      const latest = orderAlertService.getState();
      showToast({
        tone: 'error',
        title: 'Não foi possível tocar o áudio',
        description:
          latest.statusMessage ??
          `Verifique se o arquivo ${ORDER_ALERT_AUDIO.file} foi adicionado em public/audio/.`,
      });
    }
  };

  const sched = form.schedulingConfig ?? DEFAULT_SCHEDULING_CONFIG;
  const printCfg = form.printingConfig ?? DEFAULT_PRINTING_CONFIG;
  const invCfg = form.inventoryConfig ?? DEFAULT_INVENTORY_CONFIG;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
          Configurações
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'identidade' && (
            <Button type="button" variant="outline" size="sm" onClick={handleApplyPizzaSuasPreset}>
              <Sparkles className="w-4 h-4" />
              Aplicar padrão PIZZA SUAS
            </Button>
          )}
          {(activeTab === 'identidade' ||
            activeTab === 'operacao' ||
            activeTab === 'aparencia') && (
            <Button size="sm" loading={saving} onClick={() => void handleSave()}>
              <Save className="w-4 h-4" />
              Salvar configurações
            </Button>
          )}
        </div>
      </div>

      <Tabs
        items={[
          { id: 'identidade', label: 'Identidade e contato' },
          { id: 'operacao', label: 'Entrega, agenda e impressão' },
          { id: 'alarme', label: 'Alerta de novos pedidos' },
          { id: 'aparencia', label: 'Aparência e módulos' },
          { id: 'seguranca', label: 'Segurança' },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as SettingsTab)}
      />

      {activeTab === 'identidade' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Identidade da pizzaria
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome da pizzaria"
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              />
              <Input
                label="Subtítulo / Slogan"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-end">
                <Input
                  label="URL do Logotipo (SVG ou PNG)"
                  value={form.logoUrl ?? ''}
                  onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  placeholder="/images/pizzaSuasIcon.svg"
                />
                {form.logoUrl && (
                  <div className="h-10 px-3 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-[#F7F8FA] dark:bg-stone-950 flex items-center gap-2 shrink-0">
                    <img
                      src={form.logoUrl}
                      alt={form.storeName || 'Logotipo'}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 object-contain"
                    />
                    <span className="text-xs text-[#78716C]">Prévia</span>
                  </div>
                )}
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm text-[#292524] dark:text-stone-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(form.isDemoData)}
                onChange={(e) => setForm({ ...form, isDemoData: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              <span>Modo demonstração ativo (protege contra pedidos com dados fictícios)</span>
            </label>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Dados comerciais (Pix)
            </h2>
            <Input
              label="Chave Pix para recebimentos"
              value={form.pixKey ?? ''}
              onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
              placeholder="Informe sua chave Pix real"
            />
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Endereço e contato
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
              <Select
                label="Provedor do WhatsApp (notificações de pedido)"
                value={form.whatsappProvider ?? 'meta'}
                onChange={(e) =>
                  setForm({ ...form, whatsappProvider: e.target.value as 'meta' | 'evolution' })
                }
                options={[
                  { value: 'meta', label: 'Meta oficial (Cloud API) — recomendado' },
                  {
                    value: 'evolution',
                    label: 'Evolution API — grátis, risco de banimento',
                  },
                ]}
                hint="Sem escolha salva, vale o padrão do sistema (WHATSAPP_PROVIDER). A troca vale na hora, sem redeploy."
              />
              <div className="sm:col-span-2">
                <Input
                  label="Endereço completo"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'operacao' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Entrega e retirada
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E7E5E4] dark:border-stone-800 cursor-pointer">
                <span className="text-sm font-medium text-[#292524] dark:text-stone-200">
                  Aceitar entrega
                </span>
                <input
                  type="checkbox"
                  checked={form.acceptDelivery}
                  onChange={(e) => setForm({ ...form, acceptDelivery: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E7E5E4] dark:border-stone-800 cursor-pointer">
                <span className="text-sm font-medium text-[#292524] dark:text-stone-200">
                  Aceitar retirada no balcão
                </span>
                <input
                  type="checkbox"
                  checked={form.acceptPickup}
                  onChange={(e) => setForm({ ...form, acceptPickup: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
              </label>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#78716C]">
                  Bairros de entrega ({form.deliveryZones.length})
                </h3>
                <Button type="button" size="sm" variant="outline" onClick={handleAddDeliveryZone}>
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar bairro
                </Button>
              </div>

              {form.deliveryZones.length > 0 && (
                <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 rounded-lg border border-[#E7E5E4] dark:border-stone-800">
                  {form.deliveryZones.map((zone, idx) => (
                    <div
                      key={zone.id}
                      className="p-3 grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_auto] gap-3 items-end"
                    >
                      <Input
                        label="Bairro"
                        value={zone.neighborhood}
                        onChange={(e) =>
                          handleUpdateDeliveryZone(idx, { neighborhood: e.target.value })
                        }
                        placeholder="Ex.: Centro"
                      />
                      <Input
                        label="Taxa (R$)"
                        type="number"
                        step="0.5"
                        value={zone.fee}
                        onChange={(e) =>
                          handleUpdateDeliveryZone(idx, { fee: Number(e.target.value) })
                        }
                      />
                      <Input
                        label="Prazo (min)"
                        type="number"
                        value={zone.estimatedMinutes}
                        onChange={(e) =>
                          handleUpdateDeliveryZone(idx, {
                            estimatedMinutes: Number(e.target.value),
                          })
                        }
                      />
                      <div className="flex items-center justify-between sm:justify-end gap-2 pb-1">
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#78716C] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={zone.active}
                            onChange={(e) =>
                              handleUpdateDeliveryZone(idx, { active: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#F97316]"
                          />
                          Ativo
                        </label>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRemoveDeliveryZone(idx)}
                          aria-label={`Remover bairro ${zone.neighborhood}`}
                        >
                          <Trash2 className="w-4 h-4 text-[#DC2626]" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Valores, prazos e status
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Pedido mínimo (R$)"
                type="number"
                value={form.minOrderValue}
                onChange={(e) => setForm({ ...form, minOrderValue: Number(e.target.value) })}
              />
              <Input
                label="Taxa de entrega padrão (R$)"
                type="number"
                value={form.deliveryFee}
                onChange={(e) => setForm({ ...form, deliveryFee: Number(e.target.value) })}
              />
              <Input
                label="Tempo estimado (minutos)"
                type="number"
                value={form.estimatedMinutes}
                onChange={(e) => setForm({ ...form, estimatedMinutes: Number(e.target.value) })}
              />
              <Select
                label="Status de funcionamento"
                value={form.isOpenOverride}
                onChange={(e) =>
                  setForm({
                    ...form,
                    isOpenOverride: e.target.value as 'auto' | 'open' | 'closed',
                  })
                }
                options={[
                  { value: 'auto', label: 'Automático pelos horários' },
                  { value: 'open', label: 'Forçar aberta agora' },
                  { value: 'closed', label: 'Forçar fechada agora' },
                ]}
              />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Agendamento de pedidos
            </h2>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={sched.enabled}
                onChange={(e) =>
                  setForm({
                    ...form,
                    schedulingConfig: { ...sched, enabled: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#F97316]"
              />
              <span>Permitir pedidos agendados pelo cliente no checkout</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Input
                label="Intervalo (min)"
                type="number"
                value={sched.slotIntervalMinutes}
                onChange={(e) =>
                  setForm({
                    ...form,
                    schedulingConfig: { ...sched, slotIntervalMinutes: Number(e.target.value) },
                  })
                }
              />
              <Input
                label="Antecedência mín. (min)"
                type="number"
                value={sched.minLeadMinutes}
                onChange={(e) =>
                  setForm({
                    ...form,
                    schedulingConfig: { ...sched, minLeadMinutes: Number(e.target.value) },
                  })
                }
              />
              <Input
                label="Máx. pedidos / horário"
                type="number"
                value={sched.maxOrdersPerSlot}
                onChange={(e) =>
                  setForm({
                    ...form,
                    schedulingConfig: { ...sched, maxOrdersPerSlot: Number(e.target.value) },
                  })
                }
              />
              <Input
                label="Dias à frente"
                type="number"
                value={sched.maxDaysAhead}
                onChange={(e) =>
                  setForm({
                    ...form,
                    schedulingConfig: { ...sched, maxDaysAhead: Number(e.target.value) },
                  })
                }
              />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Impressão automática e estoque operacional
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Largura da bobina térmica"
                value={printCfg.paperWidth}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printingConfig: { ...printCfg, paperWidth: e.target.value as '58mm' | '80mm' },
                  })
                }
                options={[
                  { value: '80mm', label: '80mm (Padrão térmica)' },
                  { value: '58mm', label: '58mm (Compacta)' },
                ]}
              />
              <Select
                label="Modelo padrão automático"
                value={printCfg.defaultTemplate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printingConfig: {
                      ...printCfg,
                      defaultTemplate: e.target.value as 'kitchen' | 'customer' | 'cashier',
                    },
                  })
                }
                options={[
                  { value: 'kitchen', label: 'Via da Cozinha' },
                  { value: 'customer', label: 'Via do Cliente' },
                  { value: 'cashier', label: 'Via do Caixa' },
                ]}
              />
              <Select
                label="Baixa automática de estoque em"
                value={invCfg.deductOnStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    inventoryConfig: {
                      ...invCfg,
                      deductOnStatus: e.target.value as 'accepted' | 'preparing',
                    },
                  })
                }
                options={[
                  { value: 'accepted', label: 'Ao aceitar pedido' },
                  { value: 'preparing', label: 'Ao iniciar preparação' },
                ]}
              />
            </div>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={printCfg.autoPrintOnNewOrder}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      printingConfig: { ...printCfg, autoPrintOnNewOrder: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[#F97316]"
                />
                Imprimir automaticamente ao chegar pedido novo
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={printCfg.autoPrintOnAccept}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      printingConfig: { ...printCfg, autoPrintOnAccept: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[#F97316]"
                />
                Imprimir automaticamente ao aceitar pedido
              </label>
            </div>
            <Input
              label="URL da Bridge Térmica Local (opcional, para USB/ESC-POS direto)"
              value={printCfg.bridgeWebhookUrl ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  printingConfig: { ...printCfg, bridgeWebhookUrl: e.target.value },
                })
              }
              placeholder="Ex.: http://localhost:4123/print"
            />
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Horários de funcionamento
            </h2>
            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
              {form.openingHours.map((oh, idx) => (
                <div
                  key={oh.dayOfWeek}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between sm:justify-start gap-4 min-w-[180px]">
                    <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                      {oh.label}
                    </span>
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
                        aria-label={`Horário de abertura - ${oh.label}`}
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
                        aria-label={`Horário de fechamento - ${oh.label}`}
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

      {activeTab === 'alarme' && (
        <Card className="space-y-5 max-w-2xl">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E7E5E4] dark:border-stone-800">
            <Bell className="w-4 h-4 text-[#F97316]" />
            <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
              Alerta de novos pedidos
            </h2>
          </div>

          <label className="flex items-center justify-between gap-4 p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-[#292524] dark:text-stone-100 block">
                Ativar som para novos pedidos
              </span>
              <span className="text-xs text-[#78716C] dark:text-stone-400">
                Toca em loop contínuo ao entrar na Central de Pedidos ou KDS enquanto houver pedidos aguardando aceite ou recusa.
              </span>
            </div>
            <input
              type="checkbox"
              checked={alertState.enabled}
              disabled={alertState.pendingReceivedCount > 0}
              onChange={(e) => {
                const ok = orderAlertService.setEnabled(e.target.checked);
                if (!ok) {
                  showToast({
                    tone: 'info',
                    title: 'Aceite ou recuse os pedidos pendentes para desativar o alarme',
                  });
                }
              }}
              className="w-4 h-4 accent-[#F97316] shrink-0 disabled:opacity-50"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="order-alert-volume"
                className="font-semibold text-[#292524] dark:text-stone-200"
              >
                Volume do alarme
              </label>
              <span className="font-mono-tabular font-semibold text-[#78716C]">
                {Math.round(alertState.volume * 100)}%
              </span>
            </div>
            <input
              id="order-alert-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={alertState.volume}
              onChange={(e) => orderAlertService.setVolume(Number(e.target.value))}
              className="w-full accent-[#F97316] cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleTestAudio()}
            >
              <Volume2 className="w-4 h-4" />
              Testar áudio
            </Button>

            {alertState.isPlaying && alertState.pendingReceivedCount === 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => orderAlertService.stop(true)}
                className="text-[#DC2626]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Parar áudio
              </Button>
            )}
          </div>

          {alertState.statusMessage && (
            <Alert tone="warning" description={alertState.statusMessage} />
          )}

          <div className="pt-3 border-t border-[#E7E5E4] dark:border-stone-800 text-xs text-[#78716C] dark:text-stone-400 space-y-1">
            <p>Arquivo configurado em src/config/TOC.ts:</p>
            <p className="font-mono-tabular text-[#292524] dark:text-stone-200">
              {ORDER_ALERT_AUDIO.file}
            </p>
          </div>
        </Card>
      )}

      {activeTab === 'aparencia' && (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Aparência da loja
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Select
                    label="Cor principal aprovada"
                    value={
                      APPROVED_PRIMARY_COLORS.some(
                        (c) => c.hex.toUpperCase() === form.primaryColor.toUpperCase()
                      )
                        ? form.primaryColor.toUpperCase()
                        : APPROVED_PRIMARY_COLORS[0].hex
                    }
                    onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                    options={APPROVED_PRIMARY_COLORS.map((c) => ({
                      value: c.hex,
                      label: `${c.label} (${c.hex})`,
                    }))}
                  />
                </div>
                <span
                  className="w-10 h-10 rounded-lg border border-[#E7E5E4] shrink-0"
                  style={{ backgroundColor: form.primaryColor }}
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Select
                    label="Cor secundária aprovada"
                    value={
                      APPROVED_SECONDARY_COLORS.some(
                        (c) => c.hex.toUpperCase() === form.secondaryColor.toUpperCase()
                      )
                        ? form.secondaryColor.toUpperCase()
                        : APPROVED_SECONDARY_COLORS[0].hex
                    }
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                    options={APPROVED_SECONDARY_COLORS.map((c) => ({
                      value: c.hex,
                      label: `${c.label} (${c.hex})`,
                    }))}
                  />
                </div>
                <span
                  className="w-10 h-10 rounded-lg border border-[#E7E5E4] shrink-0"
                  style={{ backgroundColor: form.secondaryColor }}
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                Módulos opcionais (ative ou desative e clique em Salvar configurações)
              </h2>
            </div>
            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
              {Object.values(MODULE_CATALOG).map((mod) => {
                const diag = moduleDiagnostics[mod.id];
                const flagKey = mod.featureFlag as keyof FeaturesConfig | undefined;
                return (
                  <div key={mod.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                          {mod.name}
                        </span>
                        <Badge tone={diag.active ? 'success' : 'neutral'}>
                          {diag.active ? 'Ativo' : 'Desativado'}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#78716C] dark:text-stone-400">{mod.description}</p>
                      {diag.reason && (
                        <p className="text-xs text-[#B45309] dark:text-amber-400">{diag.reason}</p>
                      )}
                    </div>

                    {flagKey && (
                      <input
                        type="checkbox"
                        checked={Boolean(features[flagKey])}
                        onChange={(e) => handleToggleFeatureFlag(flagKey, e.target.checked)}
                        aria-label={`Alternar módulo ${mod.name}`}
                        className="w-4 h-4 accent-[#F97316] cursor-pointer shrink-0"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'seguranca' && (
        <Card className="space-y-4 max-w-2xl">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#E7E5E4] dark:border-stone-800">
            <Lock className="w-4 h-4 text-[#F97316]" />
            <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
              Segurança e controle de acesso por função (RBAC)
            </h2>
          </div>

          <Alert
            tone="info"
            title="Acesso protegido por regras de banco e funções da equipe"
            description={`O proprietário principal (${AUTHORIZED_ADMIN_EMAIL}) controla permissões de gerentes, cozinha, caixa e atendentes em Equipe e Permissões. Perfis operacionais nunca acessam áreas financeiras ou configurações críticas.`}
          />

          <div className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 p-4 space-y-2 text-xs text-[#78716C] dark:text-stone-400">
            <div className="flex items-center justify-between gap-2">
              <span>Proprietário principal</span>
              <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                {AUTHORIZED_ADMIN_EMAIL}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Provedor ativo</span>
              <span className="font-medium text-[#292524] dark:text-stone-100">
                Firebase E-mail / Senha + Regras por função (Firestore Rules)
              </span>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
