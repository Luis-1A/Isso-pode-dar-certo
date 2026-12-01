import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, testConnection } from '../../services/firebase/client';
import { customersService } from '../../services/customers/customersService';
import { productsService } from '../../services/products/productsService';

export const AUTHORIZED_ADMIN_EMAIL = 'luisfernandosantossilva1940@gmail.com';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  signingIn: boolean;
  signInAdmin: (email: string, password: string) => Promise<User>;
  sendAdminPasswordReset: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const normalizedEmail = (currentUser.email ?? '').trim().toLowerCase();
        const adminGranted =
          Boolean(currentUser.emailVerified) && normalizedEmail === AUTHORIZED_ADMIN_EMAIL;

        setIsAdmin(adminGranted);

        if (adminGranted) {
          try {
            await customersService.syncUserOnSignIn({
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              email: currentUser.email,
              photoURL: currentUser.photoURL,
            });
          } catch (syncErr) {
            console.error('Erro ao sincronizar perfil do administrador:', syncErr);
          }

          try {
            await productsService.ensureInitialSeedForAdmin();
          } catch (seedErr) {
            console.error('Erro ao popular dados iniciais:', seedErr);
          }
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  const signInAdmin = async (email: string, password: string): Promise<User> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail !== AUTHORIZED_ADMIN_EMAIL) {
      throw new Error(`Acesso restrito exclusivamente ao e-mail ${AUTHORIZED_ADMIN_EMAIL}.`);
    }
    if (!password) {
      throw new Error('Informe a senha do painel.');
    }

    setSigningIn(true);
    try {
      const result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const signedEmail = (result.user.email ?? '').trim().toLowerCase();
      if (signedEmail !== AUTHORIZED_ADMIN_EMAIL || !result.user.emailVerified) {
        await firebaseSignOut(auth);
        throw new Error('Esta conta não possui autorização verificada para acessar o painel.');
      }
      return result.user;
    } finally {
      setSigningIn(false);
    }
  };

  const sendAdminPasswordReset = async () => {
    await sendPasswordResetEmail(auth, AUTHORIZED_ADMIN_EMAIL);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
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
