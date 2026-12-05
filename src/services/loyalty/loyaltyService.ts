import {
  collection,
  doc,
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
import type { LoyaltyAccount, LoyaltyLedgerEntry, LoyaltySettings } from '../../types/domain';
import { createId } from '../../utils/formatters';

import {
  DEFAULT_LOYALTY_SETTINGS,
  applyLoyaltyDeltaSafe,
  calculatePointsEarned,
  calculatePointsRedemptionDiscount,
} from '../../utils/loyaltyEngine';

export {
  DEFAULT_LOYALTY_SETTINGS,
  applyLoyaltyDeltaSafe,
  calculatePointsEarned,
  calculatePointsRedemptionDiscount,
};

function normalizeDate(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

export const loyaltyService = {
  subscribeLoyaltySettings(onData: (settings: LoyaltySettings) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'loyaltySettings', 'default'),
      (snap) => {
        if (!snap.exists()) {
          onData(DEFAULT_LOYALTY_SETTINGS);
          return;
        }
        const d = snap.data() as Record<string, unknown>;
        onData({
          id: snap.id,
          enabled: d.enabled !== false,
          pointsPerReal: Number(d.pointsPerReal ?? 1),
          minRedeemPoints: Number(d.minRedeemPoints ?? 50),
          pointValueInReais: Number(d.pointValueInReais ?? 0.1),
          expirationDays: Number(d.expirationDays ?? 180),
          rewards: Array.isArray(d.rewards) ? (d.rewards as LoyaltySettings['rewards']) : [],
          updatedAt: normalizeDate(d.updatedAt),
        });
      },
      () => onData(DEFAULT_LOYALTY_SETTINGS)
    );
  },

  async saveLoyaltySettings(input: LoyaltySettings): Promise<void> {
    try {
      await setDoc(doc(db, 'loyaltySettings', 'default'), {
        enabled: Boolean(input.enabled),
        pointsPerReal: Math.max(0, Number(input.pointsPerReal)),
        minRedeemPoints: Math.max(1, Math.round(Number(input.minRedeemPoints))),
        pointValueInReais: Math.max(0.01, Number(input.pointValueInReais)),
        expirationDays: Math.max(0, Math.round(Number(input.expirationDays))),
        rewards: (input.rewards ?? []).slice(0, 30),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'loyaltySettings/default');
    }
  },

  subscribeUserAccount(userId: string, onData: (account: LoyaltyAccount | null) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'loyaltyAccounts', userId),
      (snap) => {
        if (!snap.exists()) {
          onData({
            userId,
            pointsBalance: 0,
            totalEarned: 0,
            totalRedeemed: 0,
          });
          return;
        }
        const d = snap.data() as Record<string, unknown>;
        onData({
          userId: snap.id,
          pointsBalance: Number(d.pointsBalance ?? 0),
          totalEarned: Number(d.totalEarned ?? 0),
          totalRedeemed: Number(d.totalRedeemed ?? 0),
          updatedAt: normalizeDate(d.updatedAt),
        });
      },
      (error) => handleFirestoreError(error, OperationType.GET, `loyaltyAccounts/${userId}`)
    );
  },

  subscribeAllAccounts(onData: (accounts: LoyaltyAccount[]) => void): Unsubscribe {
    const q = query(collection(db, 'loyaltyAccounts'), orderBy('pointsBalance', 'desc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        onData(
          snap.docs.map((d) => ({
            userId: d.id,
            pointsBalance: Number(d.data().pointsBalance ?? 0),
            totalEarned: Number(d.data().totalEarned ?? 0),
            totalRedeemed: Number(d.data().totalRedeemed ?? 0),
            updatedAt: normalizeDate(d.data().updatedAt),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loyaltyAccounts')
    );
  },

  subscribeUserLedger(userId: string, onData: (entries: LoyaltyLedgerEntry[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'loyaltyLedger'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LoyaltyLedgerEntry, 'id' | 'createdAt'>),
            createdAt: normalizeDate(d.data().createdAt),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loyaltyLedger')
    );
  },

  subscribeAdminLedger(onData: (entries: LoyaltyLedgerEntry[]) => void): Unsubscribe {
    const q = query(collection(db, 'loyaltyLedger'), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        onData(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LoyaltyLedgerEntry, 'id' | 'createdAt'>),
            createdAt: normalizeDate(d.data().createdAt),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loyaltyLedger')
    );
  },

  async grantPointsForOrder(input: {
    userId: string;
    orderId: string;
    points: number;
    description: string;
  }): Promise<boolean> {
    if (!input.userId || input.userId.startsWith('guest_') || input.points <= 0) return false;
    const entryId = `earn_${input.orderId.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 128);
    const ledgerRef = doc(db, 'loyaltyLedger', entryId);
    const accountRef = doc(db, 'loyaltyAccounts', input.userId);

    try {
      let granted = false;
      await runTransaction(db, async (tx) => {
        const [ledgerSnap, accountSnap] = await Promise.all([
          tx.get(ledgerRef),
          tx.get(accountRef),
        ]);
        if (ledgerSnap.exists()) return; // idempotente: nunca credita 2x pelo mesmo pedido

        const current = accountSnap.exists()
          ? {
              pointsBalance: Number(accountSnap.data().pointsBalance ?? 0),
              totalEarned: Number(accountSnap.data().totalEarned ?? 0),
              totalRedeemed: Number(accountSnap.data().totalRedeemed ?? 0),
            }
          : { pointsBalance: 0, totalEarned: 0, totalRedeemed: 0 };

        const next = applyLoyaltyDeltaSafe(current, input.points, 'earn');
        tx.set(accountRef, {
          userId: input.userId,
          ...next,
          updatedAt: serverTimestamp(),
        });
        tx.set(ledgerRef, {
          userId: input.userId,
          orderId: input.orderId,
          points: Math.floor(input.points),
          type: 'earn',
          description: input.description.slice(0, 160),
          createdAt: serverTimestamp(),
        });
        granted = true;
      });
      return granted;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `loyaltyLedger/${entryId}`);
    }
  },

  async reversePointsForOrder(input: {
    userId: string;
    orderId: string;
    trackingCode: string;
  }): Promise<boolean> {
    if (!input.userId || input.userId.startsWith('guest_')) return false;
    const earnId = `earn_${input.orderId.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 128);
    const revId = `rev_${input.orderId.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 128);
    const earnRef = doc(db, 'loyaltyLedger', earnId);
    const revRef = doc(db, 'loyaltyLedger', revId);
    const accountRef = doc(db, 'loyaltyAccounts', input.userId);

    try {
      let reversed = false;
      await runTransaction(db, async (tx) => {
        const [earnSnap, revSnap, accountSnap] = await Promise.all([
          tx.get(earnRef),
          tx.get(revRef),
          tx.get(accountRef),
        ]);
        if (!earnSnap.exists() || revSnap.exists() || !accountSnap.exists()) return;

        const earnedPoints = Math.max(0, Number(earnSnap.data().points ?? 0));
        if (earnedPoints <= 0) return;

        const current = {
          pointsBalance: Number(accountSnap.data().pointsBalance ?? 0),
          totalEarned: Number(accountSnap.data().totalEarned ?? 0),
          totalRedeemed: Number(accountSnap.data().totalRedeemed ?? 0),
        };
        const next = applyLoyaltyDeltaSafe(current, earnedPoints, 'reverse');

        tx.set(accountRef, {
          userId: input.userId,
          ...next,
          updatedAt: serverTimestamp(),
        });
        tx.set(revRef, {
          userId: input.userId,
          orderId: input.orderId,
          points: -earnedPoints,
          type: 'reverse',
          description: `Estorno de pontos do pedido ${input.trackingCode}`.slice(0, 160),
          createdAt: serverTimestamp(),
        });
        reversed = true;
      });
      return reversed;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `loyaltyLedger/${revId}`);
    }
  },

  async adjustPointsManually(input: {
    userId: string;
    delta: number;
    description: string;
  }): Promise<void> {
    const cleanDelta = Math.trunc(input.delta);
    if (cleanDelta === 0) return;
    const entryId = createId('loy_adj');
    const accountRef = doc(db, 'loyaltyAccounts', input.userId);
    const ledgerRef = doc(db, 'loyaltyLedger', entryId);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(accountRef);
        const current = snap.exists()
          ? {
              pointsBalance: Number(snap.data().pointsBalance ?? 0),
              totalEarned: Number(snap.data().totalEarned ?? 0),
              totalRedeemed: Number(snap.data().totalRedeemed ?? 0),
            }
          : { pointsBalance: 0, totalEarned: 0, totalRedeemed: 0 };

        const next = applyLoyaltyDeltaSafe(current, cleanDelta, 'adjust');
        tx.set(accountRef, {
          userId: input.userId,
          ...next,
          updatedAt: serverTimestamp(),
        });
        tx.set(ledgerRef, {
          userId: input.userId,
          points: cleanDelta,
          type: 'adjust',
          description: input.description.trim().slice(0, 160) || 'Ajuste manual da gestão',
          createdAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `loyaltyAccounts/${input.userId}`);
    }
  },
};
