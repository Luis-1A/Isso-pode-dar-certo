import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Coupon } from '../../types/domain';
import { SEED_COUPONS } from '../seed/initialCatalog';

export const couponsService = {
  async getCouponByCode(rawCode: string): Promise<Coupon | null> {
    const code = rawCode.trim().toUpperCase();
    if (!code) return null;
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        const seedMatch = SEED_COUPONS.find((c) => c.code === code);
        return seedMatch ?? null;
      }
      return { id: snap.id, ...(snap.data() as Omit<Coupon, 'id'>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `coupons/${code}`);
    }
  },

  subscribeAdminCoupons(onData: (coupons: Coupon[]) => void): Unsubscribe {
    const q = query(collection(db, 'coupons'), orderBy('code', 'asc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'coupons')
    );
  },

  async saveCoupon(coupon: Coupon, isNew: boolean): Promise<void> {
    const code = coupon.code.trim().toUpperCase();
    try {
      const payload = {
        code,
        discountType: coupon.discountType,
        value: Number(coupon.value),
        minOrderValue: Number(coupon.minOrderValue),
        maxUses: Number(coupon.maxUses),
        usedCount: Number(coupon.usedCount),
        active: coupon.active,
        ...(coupon.expiresAt ? { expiresAt: coupon.expiresAt } : {}),
        updatedAt: serverTimestamp(),
      };
      if (isNew) {
        await setDoc(doc(db, 'coupons', code), { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(doc(db, 'coupons', code), payload);
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `coupons/${code}`);
    }
  },

  async deleteCoupon(code: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'coupons', code));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `coupons/${code}`);
    }
  },
};
