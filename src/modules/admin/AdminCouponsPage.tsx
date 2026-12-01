import { useEffect, useState } from 'react';
import { Edit2, Plus, Tag, Trash2 } from 'lucide-react';
import { couponsService } from '../../services/coupons/couponsService';
import { useToast } from '../../app/providers/ToastProvider';
import { couponInputSchema } from '../../schemas/domain';
import { formatCurrency } from '../../utils/formatters';
import type { Coupon } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ConfirmationDialog, EmptyState } from '../../components/ui/Feedback';

function createEmptyCoupon(): Coupon {
  return {
    id: '',
    code: '',
    discountType: 'percentage',
    value: 10,
    minOrderValue: 30,
    maxUses: 100,
    usedCount: 0,
    active: true,
    expiresAt: '',
  };
}

export function AdminCouponsPage() {
  const { showToast } = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [modalState, setModalState] = useState<{ coupon: Coupon; isNew: boolean } | null>(null);
  const [deletingCoupon, setDeletingCoupon] = useState<Coupon | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = couponsService.subscribeAdminCoupons(setCoupons);
    return () => unsub();
  }, []);

  const handleSave = async () => {
    if (!modalState) return;
    const code = modalState.coupon.code.trim().toUpperCase();
    const normalized: Coupon = {
      ...modalState.coupon,
      code,
      id: code,
      expiresAt: modalState.coupon.expiresAt?.trim() || undefined,
    };

    const parsed = couponInputSchema.safeParse(normalized);
    if (!parsed.success) {
      showToast({
        tone: 'error',
        title: 'Cupom inválido',
        description: parsed.error.issues[0]?.message,
      });
      return;
    }

    setSaving(true);
    try {
      await couponsService.saveCoupon(normalized, modalState.isNew);
      showToast({ tone: 'success', title: `Cupom ${normalized.code} salvo` });
      setModalState(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar cupom',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Cupons
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Descontos percentuais ou fixos com controle de pedido mínimo, validade e limite de uso.
          </p>
        </div>
        <Button onClick={() => setModalState({ coupon: createEmptyCoupon(), isNew: true })}>
          <Plus className="w-4 h-4" />
          Novo cupom
        </Button>
      </div>

      {coupons.length === 0 ? (
        <EmptyState
          icon={<Tag className="w-5 h-5" />}
          title="Nenhum cupom cadastrado"
          description="Crie códigos promocionais para campanhas e fidelização dos clientes."
          actionLabel="Criar primeiro cupom"
          onAction={() => setModalState({ coupon: createEmptyCoupon(), isNew: true })}
        />
      ) : (
        <>
          {/* Tabela Desktop */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/70 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Código</th>
                  <th className="py-3 px-4 font-medium">Tipo</th>
                  <th className="py-3 px-4 font-medium text-right">Valor</th>
                  <th className="py-3 px-4 font-medium text-right">Limite</th>
                  <th className="py-3 px-4 font-medium text-right">Utilizações</th>
                  <th className="py-3 px-4 font-medium">Situação</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {coupons.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <span className="font-mono-tabular font-bold text-[#292524] dark:text-stone-100">
                        {c.code}
                      </span>
                      <p className="text-xs text-[#78716C]">
                        Mínimo {formatCurrency(c.minOrderValue)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#78716C] dark:text-stone-300">
                      {c.discountType === 'percentage' ? 'Percentual' : 'Valor fixo'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold">
                      {c.discountType === 'percentage' ? `${c.value}%` : formatCurrency(c.value)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#78716C]">
                      {c.maxUses}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular">
                      {c.usedCount}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge tone={c.active ? 'success' : 'neutral'}>
                        {c.active ? 'Ativo' : 'Inativo'}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setModalState({ coupon: c, isNew: false })}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void couponsService.saveCoupon({ ...c, active: !c.active }, false)
                          }
                        >
                          {c.active ? 'Desativar' : 'Ativar'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeletingCoupon(c)}
                          aria-label={`Excluir cupom ${c.code}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Lista Mobile agrupada */}
          <Card
            padding="none"
            className="md:hidden divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden"
          >
            {coupons.map((c) => (
              <div key={c.id} className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular font-bold text-sm text-[#292524] dark:text-stone-100">
                    {c.code}
                  </span>
                  <Badge tone={c.active ? 'success' : 'neutral'}>
                    {c.active ? 'Ativo' : 'Inativo'}
                  </Badge>
                </div>
                <p className="text-xs text-[#78716C] font-mono-tabular">
                  {c.discountType === 'percentage' ? `${c.value}%` : formatCurrency(c.value)} ·
                  Mínimo {formatCurrency(c.minOrderValue)} · Usos {c.usedCount}/{c.maxUses}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setModalState({ coupon: c, isNew: false })}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void couponsService.saveCoupon({ ...c, active: !c.active }, false)
                    }
                  >
                    {c.active ? 'Desativar' : 'Ativar'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeletingCoupon(c)}
                    className="text-[#DC2626]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        </>
      )}

      {/* Formulário separado em Identificação, Desconto, Validade e Limites */}
      <Modal
        open={Boolean(modalState)}
        onClose={() => setModalState(null)}
        title={modalState?.isNew ? 'Criar Cupom' : `Editar Cupom ${modalState?.coupon.code ?? ''}`}
        maxWidthClass="max-w-lg"
      >
        {modalState && (
          <div className="p-6 space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#78716C]">1. Identificação</p>
              <Input
                label="Código do cupom"
                disabled={!modalState.isNew}
                value={modalState.coupon.code}
                onChange={(e) =>
                  setModalState({
                    ...modalState,
                    coupon: { ...modalState.coupon, code: e.target.value.toUpperCase() },
                  })
                }
                placeholder="EX: PIZZA15"
              />
            </div>

            <div className="space-y-3 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <p className="text-xs font-semibold text-[#78716C]">2. Desconto</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Tipo de desconto"
                  value={modalState.coupon.discountType}
                  onChange={(e) =>
                    setModalState({
                      ...modalState,
                      coupon: {
                        ...modalState.coupon,
                        discountType: e.target.value as 'percentage' | 'fixed',
                      },
                    })
                  }
                  options={[
                    { value: 'percentage', label: 'Percentual (%)' },
                    { value: 'fixed', label: 'Valor fixo (R$)' },
                  ]}
                />
                <Input
                  label={
                    modalState.coupon.discountType === 'percentage'
                      ? 'Percentual (%)'
                      : 'Valor do desconto (R$)'
                  }
                  type="number"
                  value={modalState.coupon.value}
                  onChange={(e) =>
                    setModalState({
                      ...modalState,
                      coupon: { ...modalState.coupon, value: Number(e.target.value) },
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <p className="text-xs font-semibold text-[#78716C]">3. Validade e limites</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Pedido mínimo (R$)"
                  type="number"
                  value={modalState.coupon.minOrderValue}
                  onChange={(e) =>
                    setModalState({
                      ...modalState,
                      coupon: { ...modalState.coupon, minOrderValue: Number(e.target.value) },
                    })
                  }
                />
                <Input
                  label="Limite máximo de usos"
                  type="number"
                  value={modalState.coupon.maxUses}
                  onChange={(e) =>
                    setModalState({
                      ...modalState,
                      coupon: { ...modalState.coupon, maxUses: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <Input
                label="Data de expiração (opcional)"
                type="date"
                value={modalState.coupon.expiresAt ? modalState.coupon.expiresAt.slice(0, 10) : ''}
                onChange={(e) =>
                  setModalState({
                    ...modalState,
                    coupon: { ...modalState.coupon, expiresAt: e.target.value },
                  })
                }
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <Button variant="outline" onClick={() => setModalState(null)}>
                Cancelar
              </Button>
              <Button loading={saving} onClick={() => void handleSave()}>
                Salvar cupom
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmationDialog
        open={Boolean(deletingCoupon)}
        title="Excluir cupom"
        description={`Deseja remover o cupom "${deletingCoupon?.code}" permanentemente?`}
        confirmLabel="Excluir"
        danger
        onCancel={() => setDeletingCoupon(null)}
        onConfirm={async () => {
          if (!deletingCoupon) return;
          await couponsService.deleteCoupon(deletingCoupon.code);
          showToast({ tone: 'info', title: 'Cupom removido' });
          setDeletingCoupon(null);
        }}
      />
    </div>
  );
}
