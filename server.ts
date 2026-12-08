import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAuthoritativeQuote, type QuoteInputPayload } from './src/services/checkout/quoteEngine';
import validateSiteHandler from './api/site/validate';
import assistantHandler from './api/assistant/chat';
import whatsappNotifyHandler from './api/whatsapp/notify';
import whatsappWebhookHandler from './api/whatsapp/webhook';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'pizza-suas', version: '1.0.0' });
  });

  app.post('/api/checkout/quote', async (req, res) => {
    try {
      const result = await computeAuthoritativeQuote((req.body ?? {}) as QuoteInputPayload);
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Erro em /api/checkout/quote:', err);
      res.status(500).json({ valid: false, error: 'Erro interno ao validar o pedido.' });
    }
  });

  app.post('/api/site/validate', async (req, res) => {
    await validateSiteHandler(req, res);
  });

  app.post('/api/assistant/chat', async (req, res) => {
    await assistantHandler(req, res);
  });

  app.post('/api/whatsapp/notify', async (req, res) => {
    await whatsappNotifyHandler(req, res);
  });

  app.get('/api/whatsapp/webhook', async (req, res) => {
    await whatsappWebhookHandler(req, res);
  });

  app.post('/api/whatsapp/webhook', async (req, res) => {
    await whatsappWebhookHandler(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PIZZA SUAS server running at http://0.0.0.0:${PORT}`);
  });
}

createServer();
