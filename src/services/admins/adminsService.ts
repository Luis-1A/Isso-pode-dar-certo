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
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { AdminRecord } from '../../types/domain';

export const adminsService = {
  subscribeAdmins(onData: (admins: AdminRecord[]) => void): Unsubscribe {
    const q = query(collection(db, 'admins'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(
          snap.docs.map((d) => ({
            uid: d.id,
            email: String(d.data().email ?? ''),
            role: (d.data().role as 'admin' | 'manager') ?? 'manager',
            active: Boolean(d.data().active),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'admins')
    );
  },

  async saveStaffPermission(input: {
    uid: string;
    email: string;
    role: 'admin' | 'manager';
    active: boolean;
  }): Promise<void> {
    const cleanUid = input.uid.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        email: cleanEmail,
        role: input.role,
        active: input.active,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${cleanUid}`);
    }
  },

  async updateStaffPermission(
    uid: string,
    updates: { role: 'admin' | 'manager'; active: boolean }
  ): Promise<void> {
    try {
      await updateDoc(doc(db, 'admins', uid), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `admins/${uid}`);
    }
  },

  async removeStaffPermission(uid: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'admins', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
    }
  },
};
