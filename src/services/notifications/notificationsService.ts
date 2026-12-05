import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type {
  AdminNotification,
  Ingredient,
  NotificationCategory,
  NotificationSeverity,
  Order,
  PrintJob,
} from '../../types/domain';
import { formatCurrency } from '../../utils/formatters';

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapNotificationDoc(id: string, data: Record<string, unknown>): AdminNotification {
  return {
    id,
    eventKey: String(data.eventKey ?? id),
    category: (data.category as NotificationCategory) ?? 'new_order',
    severity: (data.severity as NotificationSeverity) ?? 'info',
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    link: String(data.link ?? '/admin/pedidos'),
    orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
    read: Boolean(data.read),
    readByUid: typeof data.readByUid === 'string' ? data.readByUid : undefined,
    readAt: typeof data.readAt === 'string' ? data.readAt : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

export interface GeneratedAlertDraft {
  eventKey: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  orderId?: string;
}

export function evaluateOperationalAlerts(params: {
  orders: ReadonlyArray<Order>;
  ingredients?: ReadonlyArray<Ingredient>;
  printJobs?: ReadonlyArray<PrintJob>;
  nowMs?: number;
}): GeneratedAlertDraft[] {
  const { orders, ingredients = [], printJobs = [], nowMs = Date.now() } = params;
  const alertsMap = new Map<string, GeneratedAlertDraft>();

  for (const order of orders) {
    const createdMs = new Date(order.createdAt).getTime();
    const ageMins = Number.isNaN(createdMs) ? 0 : Math.floor((nowMs - createdMs) / 60000);

    if (order.status === 'received') {
      const waitingKey = `waiting:${order.id}`;
      const newKey = `new:${order.id}`;
      if (ageMins >= 5) {
        alertsMap.set(waitingKey, {
          eventKey: waitingKey,
          category: 'order_waiting',
          severity: 'warning',
          title: `Pedido ${order.trackingCode} aguardando aceite`,
          message: `Cliente ${order.customerName} aguarda confirmação há ${ageMins} min.`,
          link: '/admin/pedidos',
          orderId: order.id,
        });
      } else {
        alertsMap.set(newKey, {
          eventKey: newKey,
          category: 'new_order',
          severity: 'info',
          title: `Novo pedido ${order.trackingCode}`,
          message: `${order.customerName} • ${formatCurrency(order.total)}`,
          link: '/admin/pedidos',
          orderId: order.id,
        });
      }
    }

    if (['accepted', 'preparing', 'ready'].includes(order.status) && ageMins >= 40) {
      const lateKey = `late:${order.id}`;
      alertsMap.set(lateKey, {
        eventKey: lateKey,
        category: 'order_late',
        severity: 'critical',
        title: `Pedido ${order.trackingCode} em atraso`,
        message: `Em andamento há ${ageMins} min na etapa "${order.status}".`,
        link: '/admin/cozinha',
        orderId: order.id,
      });
    }

    if (
      order.paymentMethod === 'pix' &&
      order.paymentStatus !== 'paid' &&
      !['refused', 'cancelled'].includes(order.status) &&
      ageMins >= 3
    ) {
      const payKey = `paypending:${order.id}`;
      alertsMap.set(payKey, {
        eventKey: payKey,
        category: 'payment_pending',
        severity: 'warning',
        title: `Pix pendente • ${order.trackingCode}`,
        message: `Confirme o recebimento de ${formatCurrency(order.total)} (${order.customerName}).`,
        link: '/admin/pedidos',
        orderId: order.id,
      });
    }

    if (order.scheduledFor && !['delivered', 'refused', 'cancelled'].includes(order.status)) {
      const schedMs = new Date(order.scheduledFor).getTime();
      const minsUntil = Math.floor((schedMs - nowMs) / 60000);
      if (!Number.isNaN(minsUntil) && minsUntil >= -10 && minsUntil <= 45) {
        const schedKey = `sched:${order.id}`;
        alertsMap.set(schedKey, {
          eventKey: schedKey,
          category: 'scheduled_upcoming',
          severity: 'info',
          title: `Pedido agendado próximo • ${order.trackingCode}`,
          message:
            minsUntil > 0
              ? `Horário combinado em ${minsUntil} min (${order.customerName}).`
              : `Janela agendada atingida (${order.customerName}).`,
          link: '/admin/cozinha',
          orderId: order.id,
        });
      }
    }
  }

  for (const ing of ingredients) {
    if (ing.status !== 'active') continue;
    if (ing.quantityAvailable <= ing.minStock) {
      const stockKey = `lowstock:${ing.id}`;
      const zero = ing.quantityAvailable <= 0;
      alertsMap.set(stockKey, {
        eventKey: stockKey,
        category: 'low_stock',
        severity: zero ? 'critical' : 'warning',
        title: zero ? `Ingrediente esgotado: ${ing.name}` : `Estoque baixo: ${ing.name}`,
        message: `Saldo atual: ${ing.quantityAvailable} ${ing.unit} (mínimo ${ing.minStock} ${ing.unit}).`,
        link: '/admin/estoque',
      });
    }
  }

  for (const job of printJobs.slice(0, 30)) {
    if (job.status === 'failed') {
      const errKey = `printfail:${job.id}`;
      alertsMap.set(errKey, {
        eventKey: errKey,
        category: 'print_error',
        severity: 'warning',
        title: `Falha ao imprimir ${job.trackingCode}`,
        message: job.errorMessage || 'Verifique a conexão com a impressora térmica.',
        link: '/admin/pedidos',
        orderId: job.orderId,
      });
    }
  }

  return Array.from(alertsMap.values());
}

export function sanitizeNotificationDocId(eventKey: string): string {
  return eventKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export const notificationsService = {
  subscribeNotifications(onData: (items: AdminNotification[]) => void, maxRows = 80): Unsubscribe {
    const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapNotificationDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'notifications')
    );
  },

  async syncOperationalNotifications(drafts: GeneratedAlertDraft[]): Promise<void> {
    for (const draft of drafts.slice(0, 20)) {
      const docId = sanitizeNotificationDocId(draft.eventKey);
      const ref = doc(db, 'notifications', docId);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (snap.exists()) return; // Deduplicado por eventKey
          tx.set(ref, {
            eventKey: draft.eventKey,
            category: draft.category,
            severity: draft.severity,
            title: draft.title.slice(0, 120),
            message: draft.message.slice(0, 300),
            link: draft.link,
            ...(draft.orderId ? { orderId: draft.orderId } : {}),
            read: false,
            createdAt: serverTimestamp(),
          });
        });
      } catch {
        // Silencioso para não interromper operação em caso de corrida entre operadores
      }
    }
  },

  async markAsRead(notificationId: string, actorUid: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        read: true,
        readByUid: actorUid,
        readAt: new Date().toISOString(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  },

  async markAllAsRead(notifications: AdminNotification[], actorUid: string): Promise<void> {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const nowIso = new Date().toISOString();
    try {
      const batch = writeBatch(db);
      for (const n of unread.slice(0, 100)) {
        batch.update(doc(db, 'notifications', n.id), {
          read: true,
          readByUid: actorUid,
          readAt: nowIso,
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'notifications');
    }
  },
};
