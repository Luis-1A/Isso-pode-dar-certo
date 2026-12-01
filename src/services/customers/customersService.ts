import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Address, UserPrivate, UserPublic } from '../../types/domain';

export const customersService = {
  async syncUserOnSignIn(user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  }): Promise<void> {
    const publicRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'profile');

    try {
      const safeDisplayName = (user.displayName || 'Cliente').trim().slice(0, 100) || 'Cliente';
      const safePhotoUrl =
        user.photoURL && user.photoURL.length <= 500 ? user.photoURL : undefined;

      const publicSnap = await getDoc(publicRef);
      if (!publicSnap.exists()) {
        await setDoc(publicRef, {
          uid: user.uid,
          displayName: safeDisplayName,
          ...(safePhotoUrl ? { photoUrl: safePhotoUrl } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(publicRef, {
          displayName: safeDisplayName,
          ...(safePhotoUrl ? { photoUrl: safePhotoUrl } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email || '',
          addresses: [],
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  },

  async getPrivateProfile(uid: string): Promise<UserPrivate | null> {
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
      if (!snap.exists()) return null;
      return snap.data() as UserPrivate;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}/private/profile`);
    }
  },

  async updatePrivateProfile(uid: string, data: { email: string; phone?: string; addresses: Address[] }): Promise<void> {
    try {
      await setDoc(
        doc(db, 'users', uid, 'private', 'profile'),
        {
          uid,
          email: data.email,
          ...(data.phone ? { phone: data.phone } : {}),
          addresses: data.addresses.slice(0, 10),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/private/profile`);
    }
  },

  async listCustomersForAdmin(): Promise<Array<UserPublic & { privateProfile?: UserPrivate | null }>> {
    try {
      const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(50)));
      const users = snap.docs.map((d) => d.data() as UserPublic);
      const enriched = await Promise.all(
        users.map(async (u) => {
          try {
            const p = await getDoc(doc(db, 'users', u.uid, 'private', 'profile'));
            return { ...u, privateProfile: p.exists() ? (p.data() as UserPrivate) : null };
          } catch {
            return { ...u, privateProfile: null };
          }
        })
      );
      return enriched;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  },
};
