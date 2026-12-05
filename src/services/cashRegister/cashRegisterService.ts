import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type {
  CashMovement,
  CashMovementType,
  CashSession,
  Order,
  PaymentMethod,
} from '../../types/domain';
import { createId } from '../../utils/formatters';

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapSessionDoc(id: string, data: Record<string, unknown>): CashSession {
  return {
    id,
    registerName: String(data.registerName ?? 'Caixa Principal'),
    status: data.status === 'closed' ? 'closed' : 'open',
    openedByUid: String(data.openedByUid ?? ''),
    openedByName: String(data.openedByName ?? ''),
    openingBalance: Number(data.openingBalance ?? 0),
    closedByUid: typeof data.closedByUid === 'string' ? data.closedByUid : undefined,
    closedByName: typeof data.closedByName === 'string' ? data.closedByName : undefined,
    countedCash: typeof data.countedCash === 'number' ? data.countedCash : undefined,
    expectedCash: typeof data.expectedCash === 'number' ? data.expectedCash : undefined,
    difference: typeof data.difference === 'number' ? data.difference : undefined,
    confirmedSalesTotal: typeof data.confirmedSalesTotal === 'number' ? data.confirmedSalesTotal : undefined,
    pendingOrdersTotal: typeof data.pendingOrdersTotal === 'number' ? data.pendingOrdersTotal : undefined,
    cashSalesConfirmed: typeof data.cashSalesConfirmed === 'number' ? data.cashSalesConfirmed : undefined,
    pixSalesConfirmed: typeof data.pixSalesConfirmed === 'number' ? data.pixSalesConfirmed : undefined,
    cardSalesConfirmed: typeof data.cardSalesConfirmed === 'number' ? data.cardSalesConfirmed : undefined,
    extraEntriesTotal: typeof data.extraEntriesTotal === 'number' ? data.extraEntriesTotal : undefined,
    withdrawalsTotal: typeof data.withdrawalsTotal === 'number' ? data.withdrawalsTotal : undefined,
    expensesTotal: typeof data.expensesTotal === 'number' ? data.expensesTotal : undefined,
    refundsTotal: typeof data.refundsTotal === 'number' ? data.refundsTotal : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    openedAt: normalizeTimestamp(data.openedAt),
    closedAt: data.closedAt ? normalizeTimestamp(data.closedAt) : undefined,
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

function mapMovementDoc(id: string, data: Record<string, unknown>): CashMovement {
  return {
    id,
    sessionId: String(data.sessionId ?? ''),
    orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
    type: (data.type as CashMovementType) ?? 'entry',
    paymentMethod: (data.paymentMethod as PaymentMethod) ?? 'cash',
    amount: Number(data.amount ?? 0),
    category: String(data.category ?? 'Operacional'),
    description: String(data.description ?? ''),
    confirmed: data.confirmed !== false,
    actorUid: String(data.actorUid ?? ''),
    actorName: String(data.actorName ?? ''),
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

export interface ComputedCashSummary {
  openingBalance: number;
  confirmedSalesTotal: number;
  pendingOrdersTotal: number;
  cashSalesConfirmed: number;
  pixSalesConfirmed: number;
  cardSalesConfirmed: number;
  extraEntriesTotal: number;
  withdrawalsTotal: number;
  expensesTotal: number;
  refundsTotal: number;
  expectedCash: number;
}

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

export function computeCashSessionSummary(params: {
  session: Pick<CashSession, 'openingBalance' | 'openedAt'>;
  movements: ReadonlyArray<CashMovement>;
  ordersInWindow?: ReadonlyArray<Order>;
  countedCash?: number;
}): ComputedCashSummary & { difference?: number } {
  const { session, movements, ordersInWindow = [], countedCash } = params;

  let cashSalesConfirmed = 0;
  let pixSalesConfirmed = 0;
  let cardSalesConfirmed = 0;
  let extraEntriesTotal = 0;
  let withdrawalsTotal = 0;
  let expensesTotal = 0;
  let refundsTotal = 0;
  let cashEntries = 0;
  let cashExits = 0;

  const recordedOrderIds = new Set<string>();

  for (const mov of movements) {
    const amt = Math.max(0, Number(mov.amount) || 0);
    if (mov.orderId) recordedOrderIds.add(mov.orderId);

    if (mov.type === 'sale') {
      if (!mov.confirmed) continue;
      if (mov.paymentMethod === 'cash') {
        cashSalesConfirmed += amt;
        cashEntries += amt;
      } else if (mov.paymentMethod === 'pix') {
        pixSalesConfirmed += amt;
      } else {
        cardSalesConfirmed += amt;
      }
    } else if (mov.type === 'entry' || mov.type === 'reinforcement') {
      extraEntriesTotal += amt;
      if (mov.paymentMethod === 'cash') cashEntries += amt;
    } else if (mov.type === 'withdrawal') {
      withdrawalsTotal += amt;
      if (mov.paymentMethod === 'cash') cashExits += amt;
    } else if (mov.type === 'exit') {
      expensesTotal += amt;
      if (mov.paymentMethod === 'cash') cashExits += amt;
    } else if (mov.type === 'refund') {
      refundsTotal += amt;
      if (mov.paymentMethod === 'cash') cashExits += amt;
    }
  }

  // Separa estritamente pagamentos confirmados de recebimentos ainda pendentes
  const openedMs = new Date(session.openedAt).getTime();
  let pendingOrdersTotal = 0;

  for (const order of ordersInWindow) {
    if (order.status === 'cancelled' || order.status === 'refused') continue;
    const orderMs = new Date(order.createdAt).getTime();
    if (!Number.isNaN(openedMs) && !Number.isNaN(orderMs) && orderMs < openedMs) continue;

    if (order.paymentStatus === 'paid') {
      if (!recordedOrderIds.has(order.id)) {
        if (order.paymentMethod === 'cash') {
          cashSalesConfirmed += order.total;
          cashEntries += order.total;
        } else if (order.paymentMethod === 'pix') {
          pixSalesConfirmed += order.total;
        } else {
          cardSalesConfirmed += order.total;
        }
      }
    } else if (order.paymentStatus !== 'refunded') {
      pendingOrdersTotal += order.total;
    }
  }

  const confirmedSalesTotal = round2(cashSalesConfirmed + pixSalesConfirmed + cardSalesConfirmed);
  const expectedCash = round2(session.openingBalance + cashEntries - cashExits);
  const difference =
    typeof countedCash === 'number' ? round2(countedCash - expectedCash) : undefined;

  return {
    openingBalance: round2(session.openingBalance),
    confirmedSalesTotal,
    pendingOrdersTotal: round2(pendingOrdersTotal),
    cashSalesConfirmed: round2(cashSalesConfirmed),
    pixSalesConfirmed: round2(pixSalesConfirmed),
    cardSalesConfirmed: round2(cardSalesConfirmed),
    extraEntriesTotal: round2(extraEntriesTotal),
    withdrawalsTotal: round2(withdrawalsTotal),
    expensesTotal: round2(expensesTotal),
    refundsTotal: round2(refundsTotal),
    expectedCash,
    ...(difference !== undefined ? { difference } : {}),
  };
}

export const cashRegisterService = {
  subscribeSessions(onData: (sessions: CashSession[]) => void, maxRows = 50): Unsubscribe {
    const q = query(collection(db, 'cashSessions'), orderBy('openedAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapSessionDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'cashSessions')
    );
  },

  subscribeSessionMovements(
    sessionId: string,
    onData: (movements: CashMovement[]) => void
  ): Unsubscribe {
    const q = query(
      collection(db, 'cashMovements'),
      where('sessionId', '==', sessionId),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapMovementDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'cashMovements')
    );
  },

  subscribeAllMovements(onData: (movements: CashMovement[]) => void, maxRows = 300): Unsubscribe {
    const q = query(collection(db, 'cashMovements'), orderBy('createdAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapMovementDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'cashMovements')
    );
  },

  async openSession(params: {
    registerName: string;
    openingBalance: number;
    actorUid: string;
    actorName: string;
    notes?: string;
  }): Promise<string> {
    const cleanRegister = params.registerName.trim() || 'Caixa Principal';
    const openCheck = await getDocs(
      query(
        collection(db, 'cashSessions'),
        where('status', '==', 'open'),
        where('registerName', '==', cleanRegister),
        limit(1)
      )
    );
    if (!openCheck.empty) {
      throw new Error(`Já existe uma sessão aberta para "${cleanRegister}". Feche-a antes de abrir outra.`);
    }

    const sessionId = createId('cash');
    try {
      await setDoc(doc(db, 'cashSessions', sessionId), {
        registerName: cleanRegister.slice(0, 60),
        status: 'open',
        openedByUid: params.actorUid,
        openedByName: params.actorName.trim().slice(0, 100) || 'Operador',
        openingBalance: Math.max(0, round2(params.openingBalance)),
        ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 300) } : {}),
        openedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return sessionId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `cashSessions/${sessionId}`);
    }
  },

  async closeSession(params: {
    session: CashSession;
    countedCash: number;
    summary: ComputedCashSummary;
    actorUid: string;
    actorName: string;
    notes?: string;
  }): Promise<void> {
    const { session, countedCash, summary, actorUid, actorName, notes } = params;
    const cleanCounted = Math.max(0, round2(countedCash));
    const difference = round2(cleanCounted - summary.expectedCash);
    const ref = doc(db, 'cashSessions', session.id);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error('Sessão de caixa não encontrada.');
        }
        if (snap.data().status !== 'open') {
          throw new Error('Esta sessão de caixa já foi encerrada.');
        }

        tx.update(ref, {
          status: 'closed',
          closedByUid: actorUid,
          closedByName: actorName.trim().slice(0, 100) || 'Operador',
          countedCash: cleanCounted,
          expectedCash: summary.expectedCash,
          difference,
          confirmedSalesTotal: summary.confirmedSalesTotal,
          pendingOrdersTotal: summary.pendingOrdersTotal,
          cashSalesConfirmed: summary.cashSalesConfirmed,
          pixSalesConfirmed: summary.pixSalesConfirmed,
          cardSalesConfirmed: summary.cardSalesConfirmed,
          extraEntriesTotal: summary.extraEntriesTotal,
          withdrawalsTotal: summary.withdrawalsTotal,
          expensesTotal: summary.expensesTotal,
          refundsTotal: summary.refundsTotal,
          ...(notes?.trim() ? { notes: notes.trim().slice(0, 300) } : {}),
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `cashSessions/${session.id}`);
    }
  },

  async addMovement(params: {
    sessionId: string;
    type: CashMovementType;
    paymentMethod: PaymentMethod;
    amount: number;
    category: string;
    description: string;
    confirmed?: boolean;
    orderId?: string;
    actorUid: string;
    actorName: string;
  }): Promise<string> {
    const cleanAmount = round2(params.amount);
    if (cleanAmount <= 0) {
      throw new Error('O valor da movimentação deve ser maior que zero.');
    }

    const movId = params.orderId
      ? `cash_ord_${params.orderId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
      : createId('cmov');

    try {
      await setDoc(doc(db, 'cashMovements', movId), {
        sessionId: params.sessionId,
        ...(params.orderId ? { orderId: params.orderId } : {}),
        type: params.type,
        paymentMethod: params.paymentMethod,
        amount: cleanAmount,
        category: params.category.trim().slice(0, 60) || 'Operacional',
        description: params.description.trim().slice(0, 200) || 'Movimentação financeira',
        confirmed: params.confirmed !== false,
        actorUid: params.actorUid,
        actorName: params.actorName.trim().slice(0, 100) || 'Operador',
        createdAt: serverTimestamp(),
      });
      return movId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `cashMovements/${movId}`);
    }
  },

  async recordConfirmedOrderPayment(params: {
    order: Order;
    actorUid: string;
    actorName: string;
    sessionId?: string;
  }): Promise<string | null> {
    let targetSessionId = params.sessionId;
    if (!targetSessionId) {
      const openSnap = await getDocs(
        query(collection(db, 'cashSessions'), where('status', '==', 'open'), limit(1))
      );
      if (openSnap.empty) return null;
      targetSessionId = openSnap.docs[0].id;
    }

    return this.addMovement({
      sessionId: targetSessionId,
      orderId: params.order.id,
      type: 'sale',
      paymentMethod: params.order.paymentMethod,
      amount: params.order.total,
      category: 'Venda confirmada',
      description: `Recebimento pedido ${params.order.trackingCode} (${params.order.customerName})`,
      confirmed: true,
      actorUid: params.actorUid,
      actorName: params.actorName,
    });
  },
};
