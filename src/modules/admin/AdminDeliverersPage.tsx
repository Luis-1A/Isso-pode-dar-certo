import { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, Truck } from 'lucide-react';
import { deliverersService } from '../../services/optional/optionalModulesService';
import { useToast } from '../../app/providers/ToastProvider';
import { createId } from '../../utils/formatters';
import type { Deliverer } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { ConfirmationDialog, EmptyState } from '../../components/ui/Feedback';

function createEmptyDeliverer(): Deliverer {
  return {
    id: createId('deliv'),
    name: '',
    phone: '',
    vehicle: 'Moto',
    active: true,
  };
}

export function AdminDeliverersPage() {
  const { showToast } = useToast();
  const [deliverers, setDeliverers] = useState<Deliverer[]>([]);
  const [modalState, setModalState] = useState<{ deliverer: Deliverer; isNew: boolean } | null>(
    null
  );
  const [deleting, setDeleting] = useState<Deliverer | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = deliverersService.subscribeDeliverers(setDeliverers);
    return () => unsub();
  }, []);

  const handleSave = async () => {
    if (!modalState) return;
    const d = modalState.deliverer;
    if (d.name.trim().length < 2 || d.phone.trim().length < 8) {
      showToast({ tone: 'error', title: 'Preencha nome e telefone válidos do entregador' });
      return;
    }

    setSaving(true);
    try {
      await deliverersService.saveDeliverer(
        {
          ...d,
          name: d.name.trim(),
          phone: d.phone.trim(),
          vehicle: d.vehicle.trim() || 'Moto',
        },
        modalState.isNew
      );
      setModalState(null);
      showToast({
        tone: 'success',
        title: modalState.isNew ? 'Entregador cadastrado' : 'Entregador atualizado',
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar entregador',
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
            Entregadores
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Equipe disponível para atribuição nos pedidos de entrega.
          </p>
        </div>
        <Button onClick={() => setModalState({ deliverer: createEmptyDeliverer(), isNew: true })}>
          <Plus className="w-4 h-4" />
          Novo entregador
        </Button>
      </div>

      {deliverers.length === 0 ? (
        <EmptyState
          icon={<Truck className="w-5 h-5" />}
          title="Nenhum entregador cadastrado"
          description="Cadastre os entregadores da pizzaria para atribuí-los aos pedidos em entrega."
          actionLabel="Cadastrar entregador"
          onAction={() => setModalState({ deliverer: createEmptyDeliverer(), isNew: true })}
        />
      ) : (
        <>
          {/* Tabela Desktop */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/70 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Nome</th>
                  <th className="py-3 px-4 font-medium">Telefone</th>
                  <th className="py-3 px-4 font-medium">Veículo</th>
                  <th className="py-3 px-4 font-medium">Situação</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {deliverers.map((d) => (
                  <tr
                    key={d.id}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-[#292524] dark:text-stone-100">
                      {d.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-[#78716C] dark:text-stone-300">
                      {d.phone}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#78716C] dark:text-stone-300">
                      {d.vehicle}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge tone={d.active ? 'success' : 'neutral'}>
                        {d.active ? 'Ativo' : 'Inativo'}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setModalState({ deliverer: d, isNew: false })}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void deliverersService.saveDeliverer({ ...d, active: !d.active }, false)
                          }
                        >
                          {d.active ? 'Desativar' : 'Ativar'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleting(d)}
                          aria-label={`Excluir ${d.name}`}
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
            {deliverers.map((d) => (
              <div key={d.id} className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {d.name}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#78716C]">
                      {d.phone} · {d.vehicle}
                    </p>
                  </div>
                  <Badge tone={d.active ? 'success' : 'neutral'}>
                    {d.active ? 'Ativo' : 'Inativo'}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setModalState({ deliverer: d, isNew: false })}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void deliverersService.saveDeliverer({ ...d, active: !d.active }, false)
                    }
                  >
                    {d.active ? 'Desativar' : 'Ativar'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleting(d)}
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

      <Modal
        open={Boolean(modalState)}
        onClose={() => setModalState(null)}
        title={modalState?.isNew ? 'Cadastrar Entregador' : 'Editar Entregador'}
        maxWidthClass="max-w-md"
      >
        {modalState && (
          <div className="p-6 space-y-4">
            <Input
              label="Nome completo"
              value={modalState.deliverer.name}
              onChange={(e) =>
                setModalState({
                  ...modalState,
                  deliverer: { ...modalState.deliverer, name: e.target.value },
                })
              }
            />
            <Input
              label="Telefone / WhatsApp"
              value={modalState.deliverer.phone}
              onChange={(e) =>
                setModalState({
                  ...modalState,
                  deliverer: { ...modalState.deliverer, phone: e.target.value },
                })
              }
            />
            <Input
              label="Veículo"
              value={modalState.deliverer.vehicle}
              onChange={(e) =>
                setModalState({
                  ...modalState,
                  deliverer: { ...modalState.deliverer, vehicle: e.target.value },
                })
              }
              placeholder="Moto Honda CG 160"
            />
            <div className="flex justify-end gap-2.5 pt-2">
              <Button variant="outline" onClick={() => setModalState(null)}>
                Cancelar
              </Button>
              <Button loading={saving} onClick={() => void handleSave()}>
                Salvar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmationDialog
        open={Boolean(deleting)}
        title="Excluir entregador"
        description={`Deseja remover "${deleting?.name}" da equipe de entrega?`}
        confirmLabel="Excluir"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await deliverersService.deleteDeliverer(deleting.id);
          showToast({ tone: 'info', title: 'Entregador removido' });
          setDeleting(null);
        }}
      />
    </div>
  );
}
