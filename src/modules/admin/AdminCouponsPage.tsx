import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { couponsService } from '../../services/coupons/couponsService';
import { useToast } from '../../app/providers/ToastProvider';
import { couponInputSchema } from '../../schemas/domain';
import { formatCurrency } from '../../utils/formatters';
import type { Coupon } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';

export function AdminCouponsPage() {
  const { showToast } = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<Coupon>({
    id: '',
    code: '',
    discountType: 'percentage',
    value: 10,
    minOrderValue: 30,
    maxUses: 100,
    usedCount: 0,
    active: true,
    expiresAt: '',
  });

  useEffect(() => {
    const unsub = couponsService.subscribeAdminCoupons(setCoupons);
    return () => unsub();
  }, []);

  const handleSave = async () => {
    const normalized = { ...draft, code: draft.code.trim().toUpperCase(), id: draft.code.trim().toUpperCase() };
    const parsed = couponInputSchema.safeParse(normalized);
    if (!parsed.success) {
      showToast({
        tone: 'error',
        title: 'Cupom inválido',
        description: parsed.error.issues[0]?.message,
      });
      return;
    }
    await couponsService.saveCoupon(normalized, true);
    showToast({ tone: 'success', title: `Cupom ${normalized.code} salvo!` });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Cupons</h1>
          <p className="text-sm text-zinc-500">Descontos percentuais ou fixos com limites de uso.</p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" />
          Novo cupom
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {coupons.map((c) => (
          <Card key={c.id} padding="sm" className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular font-bold text-sm">{c.code}</span>
                <Badge tone={c.active ? 'success' : 'neutral'}>
                  {c.active ? 'Ativo' : 'Inativo'}
                </Badge>
              </div>
              <p className="text-xs text-zinc-500 font-mono-tabular">
                {c.discountType === 'percentage' ? `${c.value}%` : formatCurrency(c.value)} · Mínimo{' '}
                {formatCurrency(c.minOrderValue)} · Usos: {c.usedCount}/{c.maxUses}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void couponsService.saveCoupon({ ...c, active: !c.active }, false)}
              >
                {c.active ? 'Desativar' : 'Ativar'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void couponsService.deleteCoupon(c.code)}
              >
                <Trash2 className="w-4 h-4 text-red-600" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Criar Cupom" maxWidthClass="max-w-md">
        <div className="p-6 space-y-4">
          <Input
            label="Código do cupom"
            value={draft.code}
            onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
            placeholder="EX: PIZZA15"
          />
          <Select
            label="Tipo de desconto"
            value={draft.discountType}
            onChange={(e) =>
              setDraft({ ...draft, discountType: e.target.value as 'percentage' | 'fixed' })
            }
            options={[
              { value: 'percentage', label: 'Percentual (%)' },
              { value: 'fixed', label: 'Valor fixo (R$)' },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Valor"
              type="number"
              value={draft.value}
              onChange={(e) => setDraft({ ...draft, value: Number(e.target.value) })}
            />
            <Input
              label="Pedido mínimo (R$)"
              type="number"
              value={draft.minOrderValue}
              onChange={(e) => setDraft({ ...draft, minOrderValue: Number(e.target.value) })}
            />
          </div>
          <Input
            label="Limite máximo de usos"
            type="number"
            value={draft.maxUses}
            onChange={(e) => setDraft({ ...draft, maxUses: Number(e.target.value) })}
          />
          <Button className="w-full" onClick={() => void handleSave()}>
            Salvar cupom
          </Button>
        </div>
      </Modal>
    </div>
  );
}
