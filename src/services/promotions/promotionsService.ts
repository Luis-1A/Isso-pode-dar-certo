import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type UpdateData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Combo, Promotion } from '../../types/domain';

function mapComboDoc(id: string, data: Record<string, unknown>): Combo {
  return {
    id,
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    items: Array.isArray(data.items) ? (data.items as Combo['items']) : [],
    regularPrice: Number(data.regularPrice ?? 0),
    promoPrice: Number(data.promoPrice ?? 0),
    active: Boolean(data.active),
    startsAt: typeof data.startsAt === 'string' ? data.startsAt : undefined,
    endsAt: typeof data.endsAt === 'string' ? data.endsAt : undefined,
    maxUses: Number(data.maxUses ?? 100),
    usedCount: Number(data.usedCount ?? 0),
  };
}

function mapPromotionDoc(id: string, data: Record<string, unknown>): Promotion {
  return {
    id,
    name: String(data.name ?? ''),
    description: typeof data.description === 'string' ? data.description : '',
    type: (data.type as Promotion['type']) ?? 'percentage',
    value: Number(data.value ?? 0),
    targetProductIds: Array.isArray(data.targetProductIds)
      ? (data.targetProductIds as string[])
      : [],
    targetCategoryIds: Array.isArray(data.targetCategoryIds)
      ? (data.targetCategoryIds as string[])
      : [],
    minOrderValue: Number(data.minOrderValue ?? 0),
    stackable: Boolean(data.stackable),
    active: Boolean(data.active),
    startsAt: typeof data.startsAt === 'string' ? data.startsAt : undefined,
    endsAt: typeof data.endsAt === 'string' ? data.endsAt : undefined,
    daysOfWeek: Array.isArray(data.daysOfWeek) ? (data.daysOfWeek as number[]) : [],
    maxUses: Number(data.maxUses ?? 100),
    usedCount: Number(data.usedCount ?? 0),
  };
}

export const promotionsService = {
  subscribeActiveCombos(onData: (combos: Combo[]) => void): Unsubscribe {
    const q = query(collection(db, 'combos'), where('active', '==', true));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapComboDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'combos')
    );
  },

  subscribeAdminCombos(onData: (combos: Combo[]) => void): Unsubscribe {
    const q = query(collection(db, 'combos'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapComboDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'combos')
    );
  },

  async saveCombo(combo: Combo, isNew: boolean): Promise<void> {
    const path = `combos/${combo.id}`;
    try {
      const payload: UpdateData<DocumentData> = {
        title: combo.title.trim().slice(0, 100),
        description: combo.description.trim().slice(0, 300),
        imageUrl: (combo.imageUrl ?? '').trim().slice(0, 500),
        items: combo.items.slice(0, 20),
        regularPrice: Number(combo.regularPrice),
        promoPrice: Number(combo.promoPrice),
        active: Boolean(combo.active),
        maxUses: Math.max(1, Math.round(Number(combo.maxUses))),
        usedCount: Math.max(0, Math.round(Number(combo.usedCount || 0))),
        updatedAt: serverTimestamp(),
      };
      if (combo.startsAt) payload.startsAt = combo.startsAt;
      if (combo.endsAt) payload.endsAt = combo.endsAt;

      if (isNew) {
        await setDoc(doc(db, 'combos', combo.id), { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(doc(db, 'combos', combo.id), payload);
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  },

  async deleteCombo(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'combos', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `combos/${id}`);
    }
  },

  subscribeActivePromotions(onData: (promotions: Promotion[]) => void): Unsubscribe {
    const q = query(collection(db, 'promotions'), where('active', '==', true));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapPromotionDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'promotions')
    );
  },

  subscribeAdminPromotions(onData: (promotions: Promotion[]) => void): Unsubscribe {
    const q = query(collection(db, 'promotions'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapPromotionDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'promotions')
    );
  },

  async savePromotion(promo: Promotion, isNew: boolean): Promise<void> {
    const path = `promotions/${promo.id}`;
    try {
      const payload: UpdateData<DocumentData> = {
        name: promo.name.trim().slice(0, 100),
        description: (promo.description ?? '').trim().slice(0, 300),
        type: promo.type,
        value: Number(promo.value),
        targetProductIds: promo.targetProductIds.slice(0, 50),
        targetCategoryIds: promo.targetCategoryIds.slice(0, 30),
        minOrderValue: Math.max(0, Number(promo.minOrderValue)),
        stackable: Boolean(promo.stackable),
        active: Boolean(promo.active),
        daysOfWeek: promo.daysOfWeek.slice(0, 7),
        maxUses: Math.max(1, Math.round(Number(promo.maxUses))),
        usedCount: Math.max(0, Math.round(Number(promo.usedCount || 0))),
        updatedAt: serverTimestamp(),
      };
      if (promo.startsAt) payload.startsAt = promo.startsAt;
      if (promo.endsAt) payload.endsAt = promo.endsAt;

      if (isNew) {
        await setDoc(doc(db, 'promotions', promo.id), { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(doc(db, 'promotions', promo.id), payload);
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  },

  async deletePromotion(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'promotions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `promotions/${id}`);
    }
  },
};
