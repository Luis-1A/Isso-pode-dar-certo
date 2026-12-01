import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { settingsService } from '../../services/settings/settingsService';
import { businessConfig } from '../../config/business';
import { MODULE_CATALOG } from '../../core/modules/registry';
import type { FeaturesConfig } from '../../config/features';
import type { StoreSettings } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';

export function AdminSettingsPage() {
  const { user } = useAuth();
  const { settings, features, moduleDiagnostics, setLocalFeaturePreview } = useStore();
  const { showToast } = useToast();

  const [form, setForm] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Configurações e Identidade Visual</h1>
          <p className="text-sm text-zinc-500">
            Identidade da marca, chave Pix, regras comerciais e catálogo de módulos.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={handleApplyPizzaSuasPreset}>
          Aplicar identidade demo PIZZA SUAS
        </Button>
      </div>

      <Card className="space-y-5">
        <h2 className="text-base font-semibold">Identidade Visual e Dados Comerciais</h2>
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
          <Input
            label="URL do Logotipo (SVG ou PNG)"
            value={form.logoUrl ?? ''}
            onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
            placeholder="/images/pizzaSuasIcon.svg"
          />
          <Input
            label="Chave Pix para recebimentos"
            value={form.pixKey ?? ''}
            onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
            placeholder="Informe sua chave Pix real"
          />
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
          <Input
            label="Cor principal (Hex)"
            value={form.primaryColor}
            onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
          />
          <Input
            label="Cor secundária / Tomate (Hex)"
            value={form.secondaryColor}
            onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
          />
        </div>

        <div className="flex flex-wrap gap-6 text-sm pt-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.acceptDelivery}
              onChange={(e) => setForm({ ...form, acceptDelivery: e.target.checked })}
            />
            Aceitar entrega
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.acceptPickup}
              onChange={(e) => setForm({ ...form, acceptPickup: e.target.checked })}
            />
            Aceitar retirada no balcão
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.isDemoData)}
              onChange={(e) => setForm({ ...form, isDemoData: e.target.checked })}
            />
            Exibir aviso de loja demonstrativa
          </label>
        </div>

        {/* Horários resumidos */}
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <h3 className="text-sm font-semibold">Horários de funcionamento</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {form.openingHours.map((oh, idx) => (
              <div
                key={oh.dayOfWeek}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{oh.label}</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!oh.closed}
                      onChange={(e) => {
                        const next = [...form.openingHours];
                        next[idx] = { ...oh, closed: !e.target.checked };
                        setForm({ ...form, openingHours: next });
                      }}
                    />
                    Abre
                  </label>
                </div>
                {!oh.closed && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={oh.openTime}
                      onChange={(e) => {
                        const next = [...form.openingHours];
                        next[idx] = { ...oh, openTime: e.target.value };
                        setForm({ ...form, openingHours: next });
                      }}
                      className="w-full rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-1"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      value={oh.closeTime}
                      onChange={(e) => {
                        const next = [...form.openingHours];
                        next[idx] = { ...oh, closeTime: e.target.value };
                        setForm({ ...form, openingHours: next });
                      }}
                      className="w-full rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-1"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="pt-2">
          <Button loading={saving} onClick={() => void handleSave()}>
            Salvar configurações
          </Button>
        </div>
      </Card>

      {/* Segurança de Acesso ao Painel */}
      <Card className="space-y-2">
        <div className="flex items-center gap-2 text-[#F97316]">
          <Lock className="w-4 h-4" />
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Segurança de Acesso ao Painel
          </h2>
        </div>
        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
          O acesso administrativo é protegido por autenticação com e-mail e senha no Firebase Authentication e restrito exclusivamente ao administrador principal{' '}
          <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100">
            {AUTHORIZED_ADMIN_EMAIL}
          </span>
          . Login Google e acessos secundários estão desabilitados.
        </p>
      </Card>

      {/* Diagnóstico de Módulos e Simulação de Desativação */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Catálogo de Módulos & Dependências</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Alterne módulos opcionais em pré-visualização para testar isolamento de navegação, rotas e UI sem quebrar o Core.
          </p>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {Object.values(MODULE_CATALOG).map((mod) => {
            const diag = moduleDiagnostics[mod.id];
            const flagKey = mod.featureFlag as keyof FeaturesConfig | undefined;
            return (
              <div key={mod.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{mod.name}</span>
                    <Badge tone={diag.active ? 'success' : 'neutral'}>
                      {diag.active ? 'Ativo' : 'Desativado'}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-500">{mod.description}</p>
                  {diag.reason && (
                    <p className="text-xs text-amber-600 mt-0.5">{diag.reason}</p>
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
  );
}
