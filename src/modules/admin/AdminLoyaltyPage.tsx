import React, { useEffect, useState } from 'react';
import { Award, Plus, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useToast } from '../../app/providers/ToastProvider';
import {
  DEFAULT_LOYALTY_SETTINGS,
  loyaltyService,
} from '../../services/loyalty/loyaltyService';
import type {
  LoyaltyAccount,
  LoyaltyLedgerEntry,
  LoyaltyReward,
  LoyaltySettings,
} from '../../types/domain';
import { createId, formatCurrency, formatDateTime } from '../../utils/formatters';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';

export function AdminLoyaltyPage() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<LoyaltySettings>(DEFAULT_LOYALTY_SETTINGS);
  const [accounts, setAccounts] = useState<LoyaltyAccount[]>([]);
  const [ledger, setLedger] = useState<LoyaltyLedgerEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<LoyaltyAccount | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('50');
  const [adjustReason, setAdjustReason] = useState('');

  useEffect(() => {
    const uSettings = loyaltyService.subscribeLoyaltySettings(setSettings);
    const uAccounts = loyaltyService.subscribeAllAccounts(setAccounts);
    const uLedger = loyaltyService.subscribeAdminLedger(setLedger);
    return () => {
      uSettings();
      uAccounts();
      uLedger();
    };
  }, []);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await loyaltyService.saveLoyaltySettings(settings);
      showToast({ tone: 'success', title: 'Regras de fidelidade salvas' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar regras',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const addReward = () => {
    const next: LoyaltyReward = {
      id: createId('rew'),
      title: 'Desconto Fidelidade',
      description: 'Benefício resgatável no checkout',
      pointsCost: 150,
      discountValue: 15,
      active: true,
    };
    setSettings((prev) => ({ ...prev, rewards: [...prev.rewards, next] }));
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSaving(true);
    try {
      await loyaltyService.adjustPointsManually({
        userId: adjustTarget.userId,
        delta: Number(adjustDelta),
        description: adjustReason,
      });
      showToast({ tone: 'success', title: 'Saldo ajustado com sucesso' });
      setAdjustTarget(null);
      setAdjustReason('');
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao ajustar pontos',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
          Programa de Fidelidade
        </h1>
        <p className="text-sm text-[#78716C] dark:text-stone-400">
          Pontuação automática por pedido entregue, recompensas configuráveis e extrato de clientes.
        </p>
      </div>

      <form onSubmit={(e) => void handleSaveRules(e)} className="space-y-5">
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-[#F97316]" />
              Regras de pontuação e resgate
            </h2>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              Programa ativo para clientes
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Input
              label="Pontos por R$ 1,00"
              type="number"
              step="0.1"
              value={String(settings.pointsPerReal)}
              onChange={(e) =>
                setSettings({ ...settings, pointsPerReal: Number(e.target.value) })
              }
            />
            <Input
              label="Resgate mínimo (pts)"
              type="number"
              value={String(settings.minRedeemPoints)}
              onChange={(e) =>
                setSettings({ ...settings, minRedeemPoints: Number(e.target.value) })
              }
            />
            <Input
              label="Valor por ponto (R$)"
              type="number"
              step="0.01"
              value={String(settings.pointValueInReais)}
              onChange={(e) =>
                setSettings({ ...settings, pointValueInReais: Number(e.target.value) })
              }
            />
            <Input
              label="Validade (dias)"
              type="number"
              value={String(settings.expirationDays)}
              onChange={(e) =>
                setSettings({ ...settings, expirationDays: Number(e.target.value) })
              }
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-[#E7E5E4] dark:border-stone-800">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#78716C]">Faixas de recompensa exibidas ao cliente</p>
              <Button type="button" size="sm" variant="outline" onClick={addReward}>
                <Plus className="w-3.5 h-3.5" />
                Nova recompensa
              </Button>
            </div>

            {settings.rewards.map((rw, idx) => (
              <div key={rw.id} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-5">
                  <Input
                    label={idx === 0 ? 'Título' : undefined}
                    value={rw.title}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        rewards: settings.rewards.map((item) =>
                          item.id === rw.id ? { ...item, title: e.target.value } : item
                        ),
                      })
                    }
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label={idx === 0 ? 'Pontos' : undefined}
                    type="number"
                    value={String(rw.pointsCost)}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        rewards: settings.rewards.map((item) =>
                          item.id === rw.id
                            ? { ...item, pointsCost: Number(e.target.value) }
                            : item
                        ),
                      })
                    }
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label={idx === 0 ? 'Desconto (R$)' : undefined}
                    type="number"
                    step="0.01"
                    value={String(rw.discountValue)}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        rewards: settings.rewards.map((item) =>
                          item.id === rw.id
                            ? { ...item, discountValue: Number(e.target.value) }
                            : item
                        ),
                      })
                    }
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        rewards: settings.rewards.filter((item) => item.id !== rw.id),
                      })
                    }
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              <Save className="w-4 h-4" />
              Salvar configurações de fidelidade
            </Button>
          </div>
        </Card>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden">
          <div className="px-4 py-3 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs font-semibold text-[#78716C]">
            Saldos de clientes ({accounts.length})
          </div>
          {accounts.length === 0 ? (
            <p className="p-6 text-xs text-center text-[#78716C]">Nenhum cliente pontuou ainda.</p>
          ) : (
            accounts.map((acc) => (
              <div key={acc.userId} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono-tabular font-semibold truncate">{acc.userId}</p>
                  <p className="text-[#78716C]">
                    Ganhos: {acc.totalEarned} pts · Resgatados: {acc.totalRedeemed} pts
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge tone="accent">{acc.pointsBalance} pts</Badge>
                  <Button size="sm" variant="outline" onClick={() => setAdjustTarget(acc)}>
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </Card>

        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden">
          <div className="px-4 py-3 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs font-semibold text-[#78716C]">
            Últimos lançamentos de pontos
          </div>
          {ledger.length === 0 ? (
            <p className="p-6 text-xs text-center text-[#78716C]">Sem lançamentos recentes.</p>
          ) : (
            ledger.slice(0, 20).map((entry) => (
              <div key={entry.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-medium text-[#292524] dark:text-stone-100">
                    {entry.description}
                  </p>
                  <p className="text-[#78716C]">{formatDateTime(entry.createdAt)}</p>
                </div>
                <span
                  className={`font-mono-tabular font-bold ${
                    entry.points >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                  }`}
                >
                  {entry.points >= 0 ? `+${entry.points}` : entry.points} pts (
                  {formatCurrency(Math.abs(entry.points) * settings.pointValueInReais)})
                </span>
              </div>
            ))
          )}
        </Card>
      </div>

      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Ajustar saldo manual de pontos"
        maxWidthClass="max-w-md"
      >
        {adjustTarget && (
          <form onSubmit={(e) => void handleAdjustPoints(e)} className="p-6 space-y-4">
            <p className="text-xs text-[#78716C]">
              Saldo atual: <strong className="font-mono-tabular">{adjustTarget.pointsBalance} pts</strong>
            </p>
            <Input
              label="Variação (+ para adicionar, - para remover)"
              type="number"
              required
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(e.target.value)}
            />
            <Input
              label="Motivo do ajuste"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Ex.: Cortesia por atraso na entrega"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Aplicar ajuste
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
