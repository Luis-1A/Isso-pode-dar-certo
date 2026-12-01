import type { IncomingMessage, ServerResponse } from 'node:http';
import { computeAuthoritativeQuote, type QuoteInputPayload } from '../../src/services/checkout/quoteEngine';

interface VercelRequest extends IncomingMessage {
  body?: QuoteInputPayload;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ valid: false, error: 'Método não permitido.' });
    return;
  }
  try {
    const result = await computeAuthoritativeQuote(req.body ?? {});
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Erro em /api/checkout/quote:', err);
    res.status(500).json({ valid: false, error: 'Erro interno ao validar o pedido.' });
  }
}
