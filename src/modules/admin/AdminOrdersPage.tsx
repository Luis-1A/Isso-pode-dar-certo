import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Printer, Search, MessageSquare, Send, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
import {
  chatService,
  deliverersService,
  loyaltyService,
} from '../../services/optional/optionalModulesService';
import { ALLOWED_ORDER_TRANSITIONS, ORDER_STATUS_LABELS } from '../../utils/pricing';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { integrationsConfig } from '../../config/checkout';
import type { Deliverer, Order, OrderChatMessage, OrderStatus } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Tabs, EmptyState } from '../../components/ui/Feedback';
import { Select } from '../../components/ui/Input';

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // ignore autoplay restriction
  }
}

export function AdminOrdersPage() {
  const { user } = useAuth();
  const { isModuleActive } = useStore();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [deliverers, setDeliverers] = useState<Deliverer[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedDelivererId, setSelectedDelivererId] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [updating, setUpdating] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [chatMessages, setChatMessages] = useState<OrderChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const knownReceivedIdsRef = useRef<Set<string> | null>(null);

  const deliveryEnabled = isModuleActive('deliveryManagement');
  const chatEnabled = isModuleActive('customerChat');
  const loyaltyEnabled = isModuleActive('loyalty');

  useEffect(() => {
    const unsubOrders = ordersService.subscribeAdminOrders((list) => {
      const receivedIds = new Set(list.filter((o) => o.status === 'received').map((o) => o.id));
      if (knownReceivedIdsRef.current !== null) {
        const hasNewReceived = [...receivedIds].some((id) => !knownReceivedIdsRef.current!.has(id));
        if (hasNewReceived) {
          if (soundEnabled) playNewOrderChime();
          showToast({
            tone: 'info',
            title: 'Novo pedido recebido!',
            description: 'Um novo pedido acabou de chegar na fila.',
          });
        }
      }
      knownReceivedIdsRef.current = receivedIds;
      setOrders(list);
      setSelectedOrder((prev) => (prev ? list.find((o) => o.id === prev.id) ?? null : null));
    });
    let unsubDeliv = () => {};
    if (deliveryEnabled) {
      unsubDeliv = deliverersService.subscribeDeliverers(setDeliverers);
    }
    return () => {
      unsubOrders();
      unsubDeliv();
    };
  }, [deliveryEnabled, soundEnabled]);

  useEffect(() => {
    if (!selectedOrder) {
      setChatMessages([]);
      return;
    }
    setSelectedDelivererId(selectedOrder.delivererId ?? '');
    if (!chatEnabled) return;
    const unsub = chatService.subscribeOrderMessages(selectedOrder.id, setChatMessages);
    return () => unsub();
  }, [selectedOrder, chatEnabled]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: orders.length,
      received: 0,
      accepted: 0,
      preparing: 0,
      ready: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled_group: 0,
    };
    for (const o of orders) {
      if (o.status === 'cancelled' || o.status === 'refused') counts.cancelled_group++;
      else if (o.status in counts) counts[o.status]++;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter === 'cancelled_group') {
        if (o.status !== 'cancelled' && o.status !== 'refused') return false;
      } else if (statusFilter !== 'all' && o.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${o.trackingCode} ${o.customerName} ${o.customerPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, searchTerm]);

  const handleTransition = async (order: Order, nextStatus: OrderStatus) => {
    if (!user) return;
    setUpdating(true);
    try {
      await ordersService.updateOrderStatus({
        order,
        nextStatus,
        actorUid: user.uid,
        reason:
          nextStatus === 'cancelled' || nextStatus === 'refused'
            ? cancelReason.trim() || 'Cancelado pelo administrador'
            : undefined,
        delivererId: selectedDelivererId || undefined,
      });

      if (nextStatus === 'delivered' && loyaltyEnabled) {
        const points = Math.floor(order.total * integrationsConfig.loyaltyPointsPerReal);
        if (points > 0) {
          await loyaltyService.grantPointsForOrder({
            userId: order.userId,
            orderId: order.id,
            points,
            description: `Pedido ${order.trackingCode} concluído`,
          });
        }
      }

      setCancelReason('');
      showToast({
        tone: 'success',
        title: `Pedido ${order.trackingCode} → ${ORDER_STATUS_LABELS[nextStatus]}`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao atualizar pedido',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedOrder || !chatInput.trim()) return;
    await chatService.sendMessage(selectedOrder.id, {
      senderUid: user.uid,
      senderRole: 'store',
      senderName: 'Atendimento',
      text: chatInput,
    });
    setChatInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold">Central de Pedidos</h1>
          <p className="text-sm text-zinc-500">
            Fila em tempo real, alertas de entrada, transições validadas e impressão de comanda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label="Alternar alerta sonoro"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-[#F97316]" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? 'Alerta sonoro ativo' : 'Alerta silenciado'}
          </Button>
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar código ou cliente..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Alerta visual para novos pedidos recebidos */}
      {statusCounts.received > 0 && (
        <div className="no-print rounded-xl border border-[#F97316]/40 bg-[#FFF7ED] dark:bg-orange-950/30 px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[#292524] dark:text-orange-100">
            <Bell className="w-4 h-4 text-[#DC4938] shrink-0" />
            <span>
              <strong className="font-mono-tabular">{statusCounts.received}</strong>{' '}
              {statusCounts.received === 1 ? 'novo pedido aguardando aceite' : 'novos pedidos aguardando aceite'}.
            </span>
          </div>
          <Button size="sm" onClick={() => setStatusFilter('received')}>
            Ver novos
          </Button>
        </div>
      )}

      <div className="no-print">
        <Tabs
          activeId={statusFilter}
          onChange={setStatusFilter}
          items={[
            { id: 'all', label: `Todos (${statusCounts.all})` },
            { id: 'received', label: `Novos (${statusCounts.received})` },
            { id: 'accepted', label: `Aceitos (${statusCounts.accepted})` },
            { id: 'preparing', label: `Preparação (${statusCounts.preparing})` },
            { id: 'ready', label: `Prontos (${statusCounts.ready})` },
            { id: 'out_for_delivery', label: `Entrega (${statusCounts.out_for_delivery})` },
            { id: 'delivered', label: `Concluídos (${statusCounts.delivered})` },
            { id: 'cancelled_group', label: `Cancelados (${statusCounts.cancelled_group})` },
          ]}
        />
      </div>

      {filteredOrders.length === 0 ? (
        <EmptyState
          title="Nenhum pedido encontrado"
          description="Ajuste o filtro ou aguarde novos pedidos chegarem da loja."
        />
      ) : (
        <Card padding="none" className="overflow-x-auto no-print">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                <th className="py-3 px-4 font-medium">Código</th>
                <th className="py-3 px-4 font-medium">Cliente</th>
                <th className="py-3 px-4 font-medium">Modalidade</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <td className="py-3 px-4 font-mono-tabular font-semibold">
                    {order.trackingCode}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium">{order.customerName}</p>
                    <p className="text-xs text-zinc-500 font-mono-tabular">
                      {formatDateTime(order.createdAt)}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {order.deliveryMode === 'delivery' ? 'Entrega' : 'Retirada'}
                  </td>
                  <td className="py-3 px-4">
                    <Badge
                      tone={
                        order.status === 'delivered'
                          ? 'success'
                          : order.status === 'cancelled' || order.status === 'refused'
                            ? 'danger'
                            : 'accent'
                      }
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                    {formatCurrency(order.total)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelectedOrder(order)}>
                      Gerenciar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Modal de Detalhes, Transições, Impressão e Chat */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Pedido ${selectedOrder.trackingCode}` : 'Pedido'}
        maxWidthClass="max-w-3xl"
      >
        {selectedOrder && (
          <div className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{selectedOrder.customerName}</p>
                <p className="text-xs text-zinc-500 font-mono-tabular">
                  {selectedOrder.customerPhone} ·{' '}
                  {selectedOrder.deliveryMode === 'delivery' && selectedOrder.address
                    ? `${selectedOrder.address.street}, ${selectedOrder.address.number} — ${selectedOrder.address.neighborhood}`
                    : 'Retirada no balcão'}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => window.print()} className="no-print">
                <Printer className="w-4 h-4" />
                Imprimir comanda
              </Button>
            </div>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y divide-zinc-100 dark:divide-zinc-800">
              {selectedOrder.items.map((item, idx) => (
                <div key={idx} className="p-3 flex justify-between text-sm">
                  <div>
                    <p className="font-medium">
                      {item.quantity}x{' '}
                      {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                      {item.sizeLabel})
                    </p>
                    {item.addons.length > 0 && (
                      <p className="text-xs text-zinc-500">
                        Adicionais: {item.addons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}
                      </p>
                    )}
                    {item.removedIngredients.length > 0 && (
                      <p className="text-xs text-zinc-500">
                        Sem: {item.removedIngredients.join(', ')}
                      </p>
                    )}
                    {item.notes && <p className="text-xs text-zinc-500 italic">“{item.notes}”</p>}
                  </div>
                  <span className="font-mono-tabular font-semibold">
                    {formatCurrency(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            {deliveryEnabled && selectedOrder.deliveryMode === 'delivery' && (
              <div className="no-print">
                <Select
                  label="Entregador atribuído"
                  value={selectedDelivererId}
                  onChange={(e) => setSelectedDelivererId(e.target.value)}
                  options={[
                    { value: '', label: 'Não atribuído' },
                    ...deliverers
                      .filter((d) => d.active)
                      .map((d) => ({ value: d.id, label: `${d.name} (${d.vehicle})` })),
                  ]}
                />
              </div>
            )}

            {/* Transições válidas */}
            {ALLOWED_ORDER_TRANSITIONS[selectedOrder.status].length > 0 && (
              <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800 no-print">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Atualizar status do pedido
                </span>
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_ORDER_TRANSITIONS[selectedOrder.status].map((next) => (
                    <Button
                      key={next}
                      size="sm"
                      variant={next === 'cancelled' || next === 'refused' ? 'danger' : 'primary'}
                      loading={updating}
                      onClick={() => void handleTransition(selectedOrder, next)}
                    >
                      {ORDER_STATUS_LABELS[next]}
                    </Button>
                  ))}
                </div>
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Motivo (caso recuse ou cancele)"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs"
                />
              </div>
            )}

            {/* Histórico de alterações */}
            <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Histórico de status
              </span>
              <div className="space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                {selectedOrder.statusHistory.map((h, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {ORDER_STATUS_LABELS[h.status]}
                      {h.reason ? ` — ${h.reason}` : ''}
                    </span>
                    <span className="font-mono-tabular">{formatDateTime(h.changedAt)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Chat com o cliente (módulo opcional) */}
            {chatEnabled && (
              <div className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 no-print">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#F97316]" />
                  Chat com o cliente
                </span>
                <div className="max-h-36 overflow-y-auto space-y-2 bg-zinc-50 dark:bg-zinc-950 p-3 rounded-lg">
                  {chatMessages.map((m) => (
                    <div key={m.id} className="text-xs">
                      <span className="font-semibold">{m.senderName}: </span>
                      <span>{m.text}</span>
                    </div>
                  ))}
                  {chatMessages.length === 0 && (
                    <p className="text-xs text-zinc-500">Nenhuma mensagem neste pedido.</p>
                  )}
                </div>
                <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Responder cliente..."
                    className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs"
                  />
                  <Button type="submit" size="sm">
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </form>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
