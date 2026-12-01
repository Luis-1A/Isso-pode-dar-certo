import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Deliverer, LoyaltyLedgerEntry, OrderChatMessage, Review } from '../../types/domain';
import { createId } from '../../utils/formatters';

export const reviewsService = {
  subscribeProductReviews(productId: string, onData: (reviews: Review[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'reviews'),
      where('productId', '==', productId),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'reviews')
    );
  },

  async createReview(input: {
    productId: string;
    orderId: string;
    userId: string;
    authorName: string;
    rating: number;
    comment: string;
  }): Promise<void> {
    const id = createId('rev');
    try {
      await setDoc(doc(db, 'reviews', id), {
        productId: input.productId,
        orderId: input.orderId,
        userId: input.userId,
        authorName: input.authorName,
        rating: input.rating,
        comment: input.comment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reviews/${id}`);
    }
  },

  async replyReview(reviewId: string, storeReply: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'reviews', reviewId), {
        storeReply,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reviews/${reviewId}`);
    }
  },
};

export const chatService = {
  subscribeOrderMessages(orderId: string, onData: (messages: OrderChatMessage[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'orderChats', orderId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderChatMessage, 'id'>) })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `orderChats/${orderId}/messages`)
    );
  },

  async sendMessage(
    orderId: string,
    payload: { senderUid: string; senderRole: 'customer' | 'store'; senderName: string; text: string }
  ): Promise<void> {
    const msgId = createId('msg');
    try {
      await setDoc(doc(db, 'orderChats', orderId, 'messages', msgId), {
        senderUid: payload.senderUid,
        senderRole: payload.senderRole,
        senderName: payload.senderName,
        text: payload.text.trim(),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `orderChats/${orderId}/messages/${msgId}`);
    }
  },
};

export const deliverersService = {
  subscribeDeliverers(onData: (deliverers: Deliverer[]) => void): Unsubscribe {
    const q = query(collection(db, 'deliverers'), orderBy('name', 'asc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Deliverer, 'id'>) })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'deliverers')
    );
  },

  async saveDeliverer(deliverer: Deliverer, isNew: boolean): Promise<void> {
    const path = `deliverers/${deliverer.id}`;
    try {
      const payload = {
        name: deliverer.name,
        phone: deliverer.phone,
        vehicle: deliverer.vehicle,
        active: deliverer.active,
        updatedAt: serverTimestamp(),
      };
      if (isNew) {
        await setDoc(doc(db, 'deliverers', deliverer.id), { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(doc(db, 'deliverers', deliverer.id), payload);
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  },

  async deleteDeliverer(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'deliverers', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `deliverers/${id}`);
    }
  },
};

export const loyaltyService = {
  subscribeUserLedger(userId: string, onData: (entries: LoyaltyLedgerEntry[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'loyaltyLedger'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoyaltyLedgerEntry, 'id'>) })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loyaltyLedger')
    );
  },

  async grantPointsForOrder(input: { userId: string; orderId: string; points: number; description: string }): Promise<void> {
    const entryId = createId('loy');
    try {
      await setDoc(doc(db, 'loyaltyLedger', entryId), {
        userId: input.userId,
        orderId: input.orderId,
        points: input.points,
        type: 'earn',
        description: input.description,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `loyaltyLedger/${entryId}`);
    }
  },
};
