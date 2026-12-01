import { useEffect, useState } from 'react';
import { Lock, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { settingsService } from '../../services/settings/settingsService';
import { businessConfig } from '../../config/business';
import { MODULE_CATALOG } from '../../core/modules/registry';
import type { FeaturesConfig } from '../../config/features';
import type { DeliveryZone, StoreSettings } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Alert, Tabs } from '../../components/ui/Feedback';

type SettingsTab = 'identidade' | 'operacao' | 'aparencia' | 'seguranca';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const { settings, features, moduleDiagnostics, setLocalFeaturePreview } = useStore();
  const { showToast } = useToast();

  const [form, setForm] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>('identidade');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await settingsService.saveStoreSettings(form, user.uid);
      showToast({ tone: 'success', title: 'Configurações salvas no Firestore' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar configurações',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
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
      fee: form.deliveryFee,
      estimatedMinutes: form.estimatedMinutes,
      active: true,
    };
    setForm({
      ...form,
      deliveryZones: [...form.deliveryZones, nextZone],
    });
  };

  const handleUpdateDeliveryZone = (idx: number, patch: Partial<DeliveryZone>) => {
    const next = [...form.deliveryZones];
    next[idx] = { ...next[idx], ...patch };
    setForm({ ...form, deliveryZones: next });
  };

  const handleRemoveDeliveryZone = (idx: number) => {
    setForm({
      ...form,
      deliveryZones: form.deliveryZones.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Configurações da Loja
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Identidade da pizzaria, regras de entrega, horários, aparência e segurança administrativa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleApplyPizzaSuasPreset}>
            <Sparkles className="w-4 h-4" />
            Aplicar identidade demo PIZZA SUAS
          </Button>
          {activeTab !== 'seguranca' && (
            <Button size="sm" loading={saving} onClick={() => void handleSave()}>
              <Save className="w-4 h-4" />
              Salvar configurações
            </Button>
          )}
        </div>
      </div>

      {/* Abas internas */}
      <Tabs
        items={[
          { id: 'identidade', label: 'Identidade & Contato' },
          { id: 'operacao', label: 'Entrega, Taxas & Horários' },
          { id: 'aparencia', label: 'Aparência & Módulos' },
          { id: 'seguranca', label: 'Segurança do Painel' },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as SettingsTab)}
      />

      {/* Aba 1: Identidade da pizzaria, Dados comerciais, Endereço e contato */}
      {activeTab === 'identidade' && (
        <div className="space-y-6">
          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                1. Identidade da pizzaria
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Nome público, slogan exibido no cardápio e logotipo oficial da marca.
              </p>
            </div>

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

            <label className="flex items-start gap-2.5 text-sm text-[#292524] dark:text-stone-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(form.isDemoData)}
                onChange={(e) => setForm({ ...form, isDemoData: e.target.checked })}
                className="w-4 h-4 accent-[#F97316] mt-0.5"
              />
              <span>
                <span className="font-medium block">Exibir aviso de loja demonstrativa</span>
                <span className="text-xs text-[#78716C] dark:text-stone-400">
                  Enquanto ativo, o checkout protege contra pagamentos reais com dados fictícios.
                </span>
              </span>
            </label>
          </Card>

          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                2. Dados comerciais (Pix)
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Chave utilizada para exibir orientações de pagamento via Pix no checkout.
              </p>
            </div>
            <Input
              label="Chave Pix para recebimentos"
              value={form.pixKey ?? ''}
              onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
              placeholder="Informe sua chave Pix real (CNPJ, telefone, e-mail ou aleatória)"
            />
          </Card>

          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                3. Endereço e contato
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Canais de atendimento visíveis no rodapé, acompanhamento de pedido e balcão de retirada.
              </p>
            </div>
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
              <div className="sm:col-span-2">
                <Input
                  label="Endereço completo"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Aba 2: Entrega e retirada, Valores e taxas, Horários de funcionamento */}
      {activeTab === 'operacao' && (
        <div className="space-y-6">
          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                4. Entrega e retirada
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Defina modalidades aceitas e bairros atendidos com taxa específica.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 cursor-pointer">
                <span className="text-sm font-medium text-[#292524] dark:text-stone-200">
                  Aceitar entrega (Delivery)
                </span>
                <input
                  type="checkbox"
                  checked={form.acceptDelivery}
                  onChange={(e) => setForm({ ...form, acceptDelivery: e.target.checked })}
                  className="w-4 h-4 accent-[#F97316]"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 cursor-pointer">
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
                <h3 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                  Zonas / Bairros de entrega ({form.deliveryZones.length})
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
          </Card>

          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                5. Valores, prazos e abertura
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Pedido mínimo, taxa padrão e controle manual ou automático de abertura.
              </p>
            </div>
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
          </Card>

          <Card className="space-y-4">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                6. Horários de funcionamento
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Linhas organizadas por dia da semana para leitura e ajuste rápidos.
              </p>
            </div>

            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
              {form.openingHours.map((oh, idx) => (
                <div
                  key={oh.dayOfWeek}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center justify-between sm:justify-start gap-4 min-w-[190px]">
                    <span className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                      {oh.label}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78716C] cursor-pointer">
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
                    <div className="flex items-center gap-2 sm:max-w-xs">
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
                    <span className="text-xs text-[#78716C] italic">Sem expediente neste dia</span>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Aba 3: Aparência & Módulos opcionais */}
      {activeTab === 'aparencia' && (
        <div className="space-y-6">
          <Card className="space-y-5">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                7. Aparência da loja
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Cores da identidade pública aplicadas em botões, destaques e logotipo.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Input
                    label="Cor principal (Hex)"
                    value={form.primaryColor}
                    onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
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
                  <Input
                    label="Cor secundária / Tomate (Hex)"
                    value={form.secondaryColor}
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                  />
                </div>
                <span
                  className="w-10 h-10 rounded-lg border border-[#E7E5E4] shrink-0"
                  style={{ backgroundColor: form.secondaryColor }}
                  aria-hidden="true"
                />
              </div>
            </div>
          </Card>

          <Card className="space-y-4">
            <div className="border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                9. Módulos opcionais & Diagnóstico
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                Alterne módulos em pré-visualização para testar isolamento de navegação, rotas e UI sem afetar o Core.
              </p>
            </div>

            <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
              {Object.values(MODULE_CATALOG).map((mod) => {
                const diag = moduleDiagnostics[mod.id];
                const flagKey = mod.featureFlag as keyof FeaturesConfig | undefined;
                return (
                  <div key={mod.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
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
                        onChange={(e) => setLocalFeaturePreview(flagKey, e.target.checked)}
                        aria-label={`Alternar módulo ${mod.name}`}
                        className="w-4 h-4 accent-[#F97316] cursor-pointer shrink-0"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Aba 4: Segurança de Acesso ao Painel */}
      {activeTab === 'seguranca' && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
            <Lock className="w-4 h-4 text-[#F97316]" />
            <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
              8. Segurança de acesso ao painel
            </h2>
          </div>

          <Alert
            tone="info"
            title="Acesso restrito ao administrador principal"
            description={`O acesso administrativo é protegido por autenticação com e-mail e senha no Firebase Authentication e restrito exclusivamente ao administrador ${AUTHORIZED_ADMIN_EMAIL}. Login Google e acessos secundários estão desabilitados.`}
          />

          <div className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 p-4 space-y-2 text-xs text-[#78716C] dark:text-stone-400">
            <div className="flex items-center justify-between gap-2">
              <span>Conta autorizada</span>
              <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                {AUTHORIZED_ADMIN_EMAIL}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Provedor ativo</span>
              <span className="font-medium text-[#292524] dark:text-stone-100">
                Firebase E-mail / Senha
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* Barra inferior de salvamento consistente */}
      {activeTab !== 'seguranca' && (
        <div className="flex justify-end pt-2">
          <Button loading={saving} onClick={() => void handleSave()}>
            <Save className="w-4 h-4" />
            Salvar configurações
          </Button>
        </div>
      )}
    </div>
  );
}
