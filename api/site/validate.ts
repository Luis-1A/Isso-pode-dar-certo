import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { businessConfig } from '../../src/config/business';
import { validateSiteCustomizationForPublish } from '../../src/schemas/siteCustomization';
import type { StoreSettings } from '../../src/types/domain';

const AUTHORIZED_ADMIN_EMAIL = 'luisfernandosantossilva1940@gmail.com';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function resolveFirebaseApiKey(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '../../firebase-applet-config.json'),
    path.resolve('firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as { apiKey?: string };
        if (parsed.apiKey) return parsed.apiKey;
      }
    } catch {
      // continue
    }
  }
  return process.env.VITE_FIREBASE_API_KEY || '';
}

export async function verifyAdminIdToken(
  authHeader: string | undefined
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Autenticação administrativa obrigatória.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: 'Token de sessão inválido.' };
  }

  const apiKey = resolveFirebaseApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: 'Configuração do Firebase Auth indisponível no servidor.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) {
      return { ok: false, status: 401, error: 'Sessão expirada ou token inválido. Faça login novamente.' };
    }
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = data.users?.[0];
    const email = (user?.email ?? '').trim().toLowerCase();
    if (!user?.localId || user.disabled || !user.emailVerified) {
      return {
        ok: false,
        status: 403,
        error: 'Permissão negada: conta não verificada.',
      };
    }

    if (email !== AUTHORIZED_ADMIN_EMAIL) {
      const __dirname = path.dirname(fileURLToPath(import.meta.url));
      const cfgPath = [
        path.join(process.cwd(), 'firebase-applet-config.json'),
        path.resolve(__dirname, '../../firebase-applet-config.json'),
      ].find((p) => fs.existsSync(p));
      let authorizedRole = false;
      if (cfgPath) {
        try {
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
            projectId?: string;
            firestoreDatabaseId?: string;
          };
          if (cfg.projectId) {
            const dbId = cfg.firestoreDatabaseId || '(default)';
            const docRes = await fetch(
              `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(dbId)}/documents/admins/${user.localId}`,
              { headers: { Authorization: `Bearer ${idToken}` } }
            );
            if (docRes.ok) {
              const adminDoc = (await docRes.json()) as {
                fields?: {
                  active?: { booleanValue?: boolean };
                  role?: { stringValue?: string };
                };
              };
              const isActive = adminDoc.fields?.active?.booleanValue === true;
              const role = adminDoc.fields?.role?.stringValue ?? '';
              authorizedRole = isActive && ['owner', 'manager', 'admin'].includes(role);
            }
          }
        } catch {
          authorizedRole = false;
        }
      }

      if (!authorizedRole) {
        return {
          ok: false,
          status: 403,
          error: 'Permissão negada: apenas proprietário ou gerente autorizado pode validar publicações.',
        };
      }
    }
    return { ok: true, uid: user.localId, email };
  } catch {
    return { ok: false, status: 503, error: 'Não foi possível validar a sessão administrativa.' };
  }
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { valid: false, error: 'Método não permitido.' });
    return;
  }

  const authCheck = await verifyAdminIdToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );
  if (!authCheck.ok) {
    sendJson(res, authCheck.status, { valid: false, error: authCheck.error });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const candidate = (body.settings ?? body) as Partial<StoreSettings>;
    const validation = validateSiteCustomizationForPublish(candidate, businessConfig);

    if (!validation.valid || !validation.sanitized) {
      sendJson(res, 400, {
        valid: false,
        error: validation.errors[0]?.message ?? 'Configurações inválidas para publicação.',
        errors: validation.errors,
      });
      return;
    }

    sendJson(res, 200, {
      valid: true,
      sanitizedSettings: validation.sanitized,
      validatedBy: authCheck.email,
    });
  } catch {
    sendJson(res, 400, { valid: false, error: 'Payload JSON inválido.' });
  }
}
