import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Plus, Unlock, Wallet } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import {
  cashRegisterService,
  computeCashSessionSummary,
} from '../../services/cashRegister/cashRegisterService';
import { ordersService } from '../../services/orders/ordersService';
import type {
  CashMovement,
  CashMovementType,
  CashSession,
  Order,
  PaymentMethod,
} from '../../types/domain';
import { formatCurrency, formatDateTime, paymentMethodLabel } from '../../utils/formatters';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/Feedback';

const MOVEMENT_LABELS: Record<CashMovementType, string> = {
  sale: 'Venda confirmada',
  entry: 'Entrada manual',
  reinforcement: 'Reforço de caixa',
  withdrawal: 'Sangria',
  exit: 'Despesa / Saída',
  refund: 'Estorno',
};

export function AdminCashRegisterPage() {
  const { user, staffProfile } = useAuth();
  const { showToast } = useToast();

  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  const [openModalOpen, setOpenModalOpen] = useState(false);
  const [registerName, setRegisterName] = useState('Caixa Principal');
  const [openingBalance, setOpeningBalance] = useState('150');
  const [openNotes, setOpenNotes] = useState('');

  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movType, setMovType] = useState<CashMovementType>('reinforcement');
  const [movMethod, setMovMethod] = useState<PaymentMethod>('cash');
  const [movAmount, setMovAmount] = useState('');
  const [movCategory, setMovCategory] = useState('Operacional');
  const [movDescription, setMovDescription] = useState('');

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [countedCash, setCountedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const unsubS = cashRegisterService.subscribeSessions(setSessions);
    const unsubO = ordersService.subscribeAdminOrders(setOrders, 150);
    return () => {
      unsubS();
      unsubO();
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.status === 'open') ?? null,
    [sessions]
  );

  useEffect(() => {
    if (!activeSession) {
      setMovements([]);
      return;
    }
    const unsubM = cashRegisterService.subscribeSessionMovements(activeSession.id, setMovements);
    return () => unsubM();
  }, [activeSession]);

  const liveSummary = useMemo(() => {
    if (!activeSession) return null;
    return computeCashSessionSummary({
      session: activeSession,
      movements,
      ordersInWindow: orders,
      countedCash: countedCash ? Number(countedCash) : undefined,
    });
  }, [activeSession, movements, orders, countedCash]);

  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      await cashRegisterService.openSession({
        registerName,
        openingBalance: Number(openingBalance) || 0,
        actorUid: user.uid,
        actorName: staffProfile?.displayName || user.email || 'Operador',
        notes: openNotes,
      });
      showToast({ tone: 'success', title: 'Caixa aberto com sucesso' });
      setOpenModalOpen(false);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível abrir o caixa',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeSession) return;
    setSubmitting(true);
    try {
      await cashRegisterService.addMovement({
        sessionId: activeSession.id,
        type: movType,
        paymentMethod: movMethod,
        amount: Number(movAmount),
        category: movCategory,
        description: movDescription,
        confirmed: true,
        actorUid: user.uid,
        actorName: staffProfile?.displayName || user.email || 'Operador',
      });
      showToast({ tone: 'success', title: 'Lançamento registrado no caixa' });
      setMovModalOpen(false);
      setMovAmount('');
      setMovDescription('');
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao lançar movimentação',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeSession || !liveSummary) return;
    setSubmitting(true);
    try {
      await cashRegisterService.closeSession({
        session: activeSession,
        countedCash: Number(countedCash) || 0,
        summary: liveSummary,
        actorUid: user.uid,
        actorName: staffProfile?.displayName || user.email || 'Operador',
        notes: closeNotes,
      });
      showToast({ tone: 'success', title: 'Caixa fechado e conferido' });
      setCloseModalOpen(false);
      setCountedCash('');
      setCloseNotes('');
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao fechar caixa',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const closedSessions = sessions.filter((s) => s.status === 'closed');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Controle de Caixa
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Separação rigorosa entre pagamentos confirmados em caixa e recebimentos ainda pendentes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!activeSession ? (
            <Button onClick={() => setOpenModalOpen(true)}>
              <Unlock className="w-4 h-4" />
              Abrir caixa
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setMovModalOpen(true)}>
                <Plus className="w-4 h-4" />
                Lançar movimentação
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setCountedCash(String(liveSummary?.expectedCash ?? 0));
                  setCloseModalOpen(true);
                }}
              >
                <Lock className="w-4 h-4" />
                Fechar caixa
              </Button>
            </>
          )}
        </div>
      </div>

      {activeSession && liveSummary ? (
        <>
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E5E4] dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Badge tone="success">Caixa aberto</Badge>
                <span className="font-semibold text-sm">{activeSession.registerName}</span>
              </div>
              <span className="text-xs text-[#78716C]">
                Aberto por {activeSession.openedByName} em {formatDateTime(activeSession.openedAt)}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-[#78716C]">Saldo inicial (troco)</p>
                <p className="text-lg font-bold font-mono-tabular">
                  {formatCurrency(liveSummary.openingBalance)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Recebimentos confirmados</p>
                <p className="text-lg font-bold font-mono-tabular text-[#15803D]">
                  {formatCurrency(liveSummary.confirmedSalesTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Saldo esperado na gaveta</p>
                <p className="text-lg font-bold font-mono-tabular text-[#EA580C]">
                  {formatCurrency(liveSummary.expectedCash)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#78716C]">Pedidos pendentes de baixa</p>
                <p className="text-lg font-bold font-mono-tabular text-[#D97706]">
                  {formatCurrency(liveSummary.pendingOrdersTotal)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-[#E7E5E4] dark:border-stone-800 text-xs">
              <div>
                <span className="text-[#78716C]">Dinheiro confirmado</span>
                <p className="font-mono-tabular font-semibold">
                  {formatCurrency(liveSummary.cashSalesConfirmed)}
                </p>
              </div>
              <div>
                <span className="text-[#78716C]">Pix confirmado</span>
                <p className="font-mono-tabular font-semibold">
                  {formatCurrency(liveSummary.pixSalesConfirmed)}
                </p>
              </div>
              <div>
                <span className="text-[#78716C]">Cartão confirmado</span>
                <p className="font-mono-tabular font-semibold">
                  {formatCurrency(liveSummary.cardSalesConfirmed)}
                </p>
              </div>
              <div>
                <span className="text-[#78716C]">Reforços / Entradas</span>
                <p className="font-mono-tabular font-semibold text-[#15803D]">
                  +{formatCurrency(liveSummary.extraEntriesTotal)}
                </p>
              </div>
              <div>
                <span className="text-[#78716C]">Sangrias / Despesas</span>
                <p className="font-mono-tabular font-semibold text-[#DC2626]">
                  -{formatCurrency(liveSummary.withdrawalsTotal + liveSummary.expensesTotal + liveSummary.refundsTotal)}
                </p>
              </div>
            </div>
          </Card>

          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            <div className="px-4 py-3 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs font-semibold text-[#78716C]">
              Movimentações da sessão atual ({movements.length})
            </div>
            {movements.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#78716C]">
                Nenhuma movimentação registrada ainda nesta sessão.
              </p>
            ) : (
              movements.map((mov) => {
                const isNegative =
                  mov.type === 'exit' || mov.type === 'withdrawal' || mov.type === 'refund';
                return (
                  <div key={mov.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone={isNegative ? 'danger' : 'success'}>
                          {MOVEMENT_LABELS[mov.type]}
                        </Badge>
                        <span className="font-medium text-[#78716C]">
                          {paymentMethodLabel(mov.paymentMethod)}
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-[#292524] dark:text-stone-100 mt-1">
                        {mov.description}
                      </p>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <p className={isNegative ? 'font-bold text-[#DC2626]' : 'font-bold text-[#15803D]'}>
                        {isNegative ? '-' : '+'}
                        {formatCurrency(mov.amount)}
                      </p>
                      <p className="text-[#78716C]">{formatDateTime(mov.createdAt)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </>
      ) : (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="Nenhum caixa aberto no momento"
          description="Abra um caixa informando o troco inicial para registrar entradas, sangrias e fechamento."
        />
      )}

      {closedSessions.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-[#292524] dark:text-stone-100">
            Histórico de fechamentos
          </h2>
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {closedSessions.slice(0, 15).map((cs) => (
              <div key={cs.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                    {cs.registerName} · Fechado por {cs.closedByName || cs.openedByName}
                  </p>
                  <p className="text-[#78716C]">
                    {formatDateTime(cs.openedAt)} até {cs.closedAt ? formatDateTime(cs.closedAt) : '-'}
                  </p>
                </div>
                <div className="flex items-center gap-4 font-mono-tabular">
                  <div>
                    <span className="text-[#78716C]">Confirmado: </span>
                    <strong>{formatCurrency(cs.confirmedSalesTotal ?? 0)}</strong>
                  </div>
                  <div>
                    <span className="text-[#78716C]">Contado: </span>
                    <strong>{formatCurrency(cs.countedCash ?? 0)}</strong>
                  </div>
                  <Badge
                    tone={
                      Math.abs(cs.difference ?? 0) < 0.01
                        ? 'success'
                        : (cs.difference ?? 0) > 0
                          ? 'info'
                          : 'danger'
                    }
                  >
                    Dif.: {formatCurrency(cs.difference ?? 0)}
                  </Badge>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      <Modal open={openModalOpen} onClose={() => setOpenModalOpen(false)} title="Abrir sessão de caixa" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleOpenSession(e)} className="p-6 space-y-4">
          <Input
            label="Identificação do caixa"
            required
            value={registerName}
            onChange={(e) => setRegisterName(e.target.value)}
          />
          <Input
            label="Saldo inicial / Troco em gaveta (R$)"
            type="number"
            step="0.01"
            required
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
          />
          <Input
            label="Observações de abertura"
            value={openNotes}
            onChange={(e) => setOpenNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpenModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={submitting}>
              Abrir caixa
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={movModalOpen} onClose={() => setMovModalOpen(false)} title="Movimentação de caixa" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleAddMovement(e)} className="p-6 space-y-4">
          <Select
            label="Tipo"
            value={movType}
            onChange={(e) => setMovType(e.target.value as CashMovementType)}
            options={[
              { value: 'reinforcement', label: 'Reforço de troco (+)' },
              { value: 'entry', label: 'Entrada avulsa (+)' },
              { value: 'withdrawal', label: 'Sangria (-)' },
              { value: 'exit', label: 'Despesa / Pagamento (-)' },
              { value: 'refund', label: 'Estorno (-)' },
            ]}
          />
          <Select
            label="Meio"
            value={movMethod}
            onChange={(e) => setMovMethod(e.target.value as PaymentMethod)}
            options={[
              { value: 'cash', label: 'Dinheiro' },
              { value: 'pix', label: 'Pix' },
              { value: 'card_on_delivery', label: 'Cartão' },
            ]}
          />
          <Input
            label="Valor (R$)"
            type="number"
            step="0.01"
            required
            value={movAmount}
            onChange={(e) => setMovAmount(e.target.value)}
          />
          <Input
            label="Categoria"
            required
            value={movCategory}
            onChange={(e) => setMovCategory(e.target.value)}
          />
          <Input
            label="Descrição"
            required
            value={movDescription}
            onChange={(e) => setMovDescription(e.target.value)}
            placeholder="Ex.: Compra de gelo / pagamento motoboy"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMovModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={submitting}>
              Registrar
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={closeModalOpen} onClose={() => setCloseModalOpen(false)} title="Fechar e conferir caixa" maxWidthClass="max-w-md">
        {liveSummary && (
          <form onSubmit={(e) => void handleCloseSession(e)} className="p-6 space-y-4">
            <div className="rounded-lg bg-[#F7F8FA] dark:bg-stone-950 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span>Saldo esperado na gaveta:</span>
                <strong className="font-mono-tabular">{formatCurrency(liveSummary.expectedCash)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Recebimentos confirmados (Dinheiro/Pix/Cartão):</span>
                <strong className="font-mono-tabular">{formatCurrency(liveSummary.confirmedSalesTotal)}</strong>
              </div>
              <div className="flex justify-between text-[#D97706]">
                <span>Pedidos em aberto/pendentes:</span>
                <strong className="font-mono-tabular">{formatCurrency(liveSummary.pendingOrdersTotal)}</strong>
              </div>
            </div>

            <Input
              label="Valor físico contado em dinheiro (R$)"
              type="number"
              step="0.01"
              required
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
            />
            <Input
              label="Observações de fechamento"
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCloseModalOpen(false)}>
                Voltar
              </Button>
              <Button type="submit" variant="danger" loading={submitting}>
                Confirmar fechamento
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
