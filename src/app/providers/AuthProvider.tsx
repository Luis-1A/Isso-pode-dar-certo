import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, testConnection } from '../../services/firebase/client';
import { adminsService } from '../../services/admins/adminsService';
import { customersService } from '../../services/customers/customersService';
import { productsService } from '../../services/products/productsService';
import {
  ALL_ADMIN_PERMISSIONS,
  getEffectiveStaffPermissions,
  hasStaffPermission,
  normalizeStaffRole,
} from '../../utils/rbac';
import type { AdminRecord, StaffRole } from '../../types/domain';
import type { AdminPermission } from '../../types/modules';

export const AUTHORIZED_ADMIN_EMAIL = 'luisfernandosantossilva1940@gmail.com';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  staffProfile: AdminRecord | null;
  staffRole: StaffRole | null;
  staffPermissions: AdminPermission[];
  hasPermission: (permission: AdminPermission) => boolean;
  signingIn: boolean;
  signInAdmin: (email: string, password: string) => Promise<User>;
  sendAdminPasswordReset: (targetEmail?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staffProfile, setStaffProfile] = useState<AdminRecord | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser && currentUser.emailVerified) {
        const normalizedEmail = (currentUser.email ?? '').trim().toLowerCase();
        let resolvedProfile: AdminRecord | null = null;

        if (normalizedEmail === AUTHORIZED_ADMIN_EMAIL) {
          resolvedProfile = {
            uid: currentUser.uid,
            email: normalizedEmail,
            displayName: currentUser.displayName ?? 'Proprietário',
            role: 'owner',
            permissions: [...ALL_ADMIN_PERMISSIONS],
            active: true,
          };
        } else {
          const staffDoc = await adminsService.getAdminRecord(currentUser.uid);
          if (staffDoc && staffDoc.active) {
            resolvedProfile = staffDoc;
          }
        }

        setStaffProfile(resolvedProfile);

        if (resolvedProfile) {
          try {
            await customersService.syncUserOnSignIn({
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              email: currentUser.email,
              photoURL: currentUser.photoURL,
            });
          } catch (syncErr) {
            console.error('Erro ao sincronizar perfil da equipe:', syncErr);
          }

          if (
            normalizeStaffRole(resolvedProfile.role) === 'owner' ||
            normalizeStaffRole(resolvedProfile.role) === 'manager'
          ) {
            try {
              await productsService.ensureInitialSeedForAdmin();
            } catch (seedErr) {
              console.error('Erro ao popular dados iniciais:', seedErr);
            }
          }
        }
      } else {
        setStaffProfile(null);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  const signInAdmin = async (email: string, password: string): Promise<User> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new Error('Informe um e-mail válido.');
    }
    if (!password) {
      throw new Error('Informe a senha do painel.');
    }

    setSigningIn(true);
    try {
      const result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const signedEmail = (result.user.email ?? '').trim().toLowerCase();
      if (!result.user.emailVerified) {
        await firebaseSignOut(auth);
        throw new Error('Verifique o e-mail desta conta antes de acessar o painel.');
      }

      if (signedEmail !== AUTHORIZED_ADMIN_EMAIL) {
        const staffDoc = await adminsService.getAdminRecord(result.user.uid);
        if (!staffDoc || !staffDoc.active) {
          await firebaseSignOut(auth);
          throw new Error('Esta conta não possui acesso ativo cadastrado pela gestão.');
        }
        setStaffProfile(staffDoc);
      } else {
        setStaffProfile({
          uid: result.user.uid,
          email: signedEmail,
          displayName: result.user.displayName ?? 'Proprietário',
          role: 'owner',
          permissions: [...ALL_ADMIN_PERMISSIONS],
          active: true,
        });
      }
      return result.user;
    } finally {
      setSigningIn(false);
    }
  };

  const sendAdminPasswordReset = async (targetEmail?: string) => {
    const clean = (targetEmail ?? AUTHORIZED_ADMIN_EMAIL).trim().toLowerCase();
    await sendPasswordResetEmail(auth, clean || AUTHORIZED_ADMIN_EMAIL);
  };

  const signOut = async () => {
    setStaffProfile(null);
    await firebaseSignOut(auth);
  };

  const staffRole = useMemo(
    () => (staffProfile ? normalizeStaffRole(staffProfile.role) : null),
    [staffProfile]
  );
  const staffPermissions = useMemo(
    () => getEffectiveStaffPermissions(staffProfile),
    [staffProfile]
  );
  const isAdmin = Boolean(staffProfile && staffProfile.active);
  const hasPermission = (permission: AdminPermission) =>
    hasStaffPermission(staffProfile, permission);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        staffProfile,
        staffRole,
        staffPermissions,
        hasPermission,
        signingIn,
        signInAdmin,
        sendAdminPasswordReset,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
