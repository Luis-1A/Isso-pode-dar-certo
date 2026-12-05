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
  type DocumentData,
  type UpdateData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import { normalizeStaffRole, ROLE_DEFAULT_PERMISSIONS } from '../../utils/rbac';
import type { AdminRecord, StaffRole } from '../../types/domain';
import type { AdminPermission } from '../../types/modules';

function mapAdminDoc(uid: string, data: Record<string, unknown>): AdminRecord {
  const role = normalizeStaffRole(typeof data.role === 'string' ? data.role : 'attendant');
  const rawPermissions = Array.isArray(data.permissions)
    ? data.permissions.filter((p): p is AdminPermission => typeof p === 'string')
    : undefined;
  return {
    uid,
    email: String(data.email ?? ''),
    displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
    role,
    permissions: rawPermissions && rawPermissions.length > 0 ? rawPermissions : ROLE_DEFAULT_PERMISSIONS[role],
    active: Boolean(data.active),
  };
}

export const adminsService = {
  async getAdminRecord(uid: string): Promise<AdminRecord | null> {
    try {
      const snap = await getDoc(doc(db, 'admins', uid));
      if (!snap.exists()) return null;
      return mapAdminDoc(snap.id, snap.data() as Record<string, unknown>);
    } catch {
      return null;
    }
  },

  subscribeAdmins(onData: (admins: AdminRecord[]) => void): Unsubscribe {
    const q = query(collection(db, 'admins'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapAdminDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'admins')
    );
  },

  async saveStaffPermission(input: {
    uid: string;
    email: string;
    displayName?: string;
    role: StaffRole;
    permissions?: AdminPermission[];
    active: boolean;
  }): Promise<void> {
    const cleanUid = input.uid.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanName = input.displayName?.trim() || cleanEmail.split('@')[0] || 'Equipe';
    const perms =
      input.permissions && input.permissions.length > 0
        ? input.permissions.slice(0, 25)
        : ROLE_DEFAULT_PERMISSIONS[input.role];
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        email: cleanEmail,
        displayName: cleanName.slice(0, 100),
        role: input.role,
        permissions: perms,
        active: input.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${cleanUid}`);
    }
  },

  async updateStaffPermission(
    uid: string,
    updates: {
      displayName?: string;
      role: StaffRole;
      permissions?: AdminPermission[];
      active: boolean;
    }
  ): Promise<void> {
    try {
      const payload: UpdateData<DocumentData> = {
        role: updates.role,
        permissions:
          updates.permissions && updates.permissions.length > 0
            ? updates.permissions.slice(0, 25)
            : ROLE_DEFAULT_PERMISSIONS[updates.role],
        active: updates.active,
        updatedAt: serverTimestamp(),
      };
      if (updates.displayName !== undefined) {
        payload.displayName = updates.displayName.trim().slice(0, 100);
      }
      await updateDoc(doc(db, 'admins', uid), payload);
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
