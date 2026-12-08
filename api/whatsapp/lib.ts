// Auxiliares de servidor dos endpoints WhatsApp (api/whatsapp/*).

import {
  decodeFirestoreDoc,
  fetchFirestoreDocRest,
  type FirestoreValue,
} from '../../src/services/checkout/quoteEngine.js';

/**
 * Busca um documento do Firestore via REST usando o ID token do admin.
 * As regras do Firestore se aplicam (o admin precisa ter leitura no doc).
 */
export async function fetchFirestoreDocRestAuthed(
  docPath: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
  const firestoreDatabaseId =
    process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '(default)';
  if (!projectId) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(
      firestoreDatabaseId
    )}/documents/${docPath}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      fields?: Record<string, FirestoreValue>;
    };
    if (!data.name) return null;
    return decodeFirestoreDoc({ name: data.name, fields: data.fields });
  } catch {
    return null;
  }
}

/** Busca o documento público de rastreio de um pedido pelo token (leitura pública). */
export async function fetchOrderTrackingByToken(
  token: string
): Promise<Record<string, unknown> | null> {
  if (!token || token.length < 12) return null;
  return fetchFirestoreDocRest(`orderTracking/${token}`);
}

/** Busca as configurações públicas da loja (inclui a escolha do provedor WhatsApp). */
export async function fetchStoreSettingsPublic(): Promise<Record<string, unknown> | null> {
  return fetchFirestoreDocRest('storeSettings/public');
}
