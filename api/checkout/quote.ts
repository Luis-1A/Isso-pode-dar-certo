import type { IncomingMessage, ServerResponse } from 'node:http';
import { computeAuthoritativeQuote, type QuoteInputPayload } from '../../src/services/checkout/quoteEngine.js';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<QuoteInputPayload> {
  if (req.body && typeof req.body === 'object') {
    return req.body as QuoteInputPayload;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as QuoteInputPayload) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as QuoteInputPayload;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { valid: false, error: 'Método não permitido.' });
    return;
  }

  try {
    const payload = await readJsonBody(req);
    const result = await computeAuthoritativeQuote(payload);
    sendJson(res, result.status, result.body);
  } catch (err) {
    console.error('Erro em /api/checkout/quote:', err);
    sendJson(res, 500, { valid: false, error: 'Erro interno ao validar o pedido.' });
  }
}
