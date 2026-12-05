import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCheck, ExternalLink } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { notificationsService } from '../../services/notifications/notificationsService';
import type { AdminNotification } from '../../types/domain';
import { formatDateTime } from '../../utils/formatters';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, Tabs } from '../../components/ui/Feedback';

const SEVERITY_TONE: Record<AdminNotification['severity'], 'info' | 'warning' | 'danger'> = {
  info: 'info',
  warning: 'warning',
  critical: 'danger',
};

const CATEGORY_LABELS: Record<AdminNotification['category'], string> = {
  new_order: 'Novo pedido',
  order_waiting: 'Aguardando aceite',
  order_late: 'Em atraso',
  low_stock: 'Estoque baixo',
  payment_pending: 'Pagamento pendente',
  scheduled_upcoming: 'Pedido agendado',
  print_error: 'Impressão',
};

export function AdminNotificationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [filter, setFilter] = useState<'unread' | 'all'>('unread');
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    const unsub = notificationsService.subscribeNotifications(setItems);
    return () => unsub();
  }, []);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.read) : items),
    [items, filter]
  );

  const handleMarkRead = async (notification: AdminNotification) => {
    if (!user || notification.read) return;
    await notificationsService.markAsRead(notification.id, user.uid);
  };

  const handleMarkAll = async () => {
    if (!user || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationsService.markAllAsRead(items, user.uid);
      showToast({ tone: 'success', title: 'Alertas marcados como lidos' });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Centro de Notificações
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Alertas operacionais em tempo real sobre pedidos, pagamentos, agendamento e estoque.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          disabled={unreadCount === 0}
          loading={markingAll}
          onClick={() => void handleMarkAll()}
        >
          <CheckCheck className="w-4 h-4" />
          Marcar todas como lidas ({unreadCount})
        </Button>
      </div>

      <Tabs
        items={[
          { id: 'unread', label: 'Não lidas', count: unreadCount },
          { id: 'all', label: 'Todas', count: items.length },
        ]}
        activeId={filter}
        onChange={(id) => setFilter(id as 'unread' | 'all')}
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-5 h-5" />}
          title={filter === 'unread' ? 'Nenhum alerta pendente' : 'Nenhuma notificação registrada'}
          description="Novos alertas aparecerão automaticamente quando houver eventos operacionais."
        />
      ) : (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden">
          {visible.map((item) => (
            <div
              key={item.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONE[item.severity]}>
                    {CATEGORY_LABELS[item.category]}
                  </Badge>
                  {!item.read && (
                    <span className="w-2 h-2 rounded-full bg-[#F97316]" aria-label="Não lida" />
                  )}
                  <span className="text-xs font-mono-tabular text-[#78716C]">
                    {formatDateTime(item.createdAt)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                  {item.title}
                </p>
                <p className="text-xs text-[#78716C] dark:text-stone-400">
                  {item.message}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link to={item.link}>
                  <Button size="sm" variant="outline">
                    Abrir
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </Link>
                {!item.read && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleMarkRead(item)}
                  >
                    <Check className="w-4 h-4" />
                    Lida
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
