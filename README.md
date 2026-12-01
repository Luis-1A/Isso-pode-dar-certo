# PIZZA SUAS — Primeira Instalação Independente

Instalação demonstrativa completa da **PIZZA SUAS**, construída sobre o produto-base modular (`PRODUCT BASE + CLIENT INSTALLATION + CLIENT CUSTOMIZATION`) com identidade visual própria, cardápio em 6 categorias, checkout em 6 etapas com Pix e validação no servidor, rastreamento público e painel administrativo completo.

## Tecnologias

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts
- **Backend / API**: Express (`server.ts`, porta `3000`) e funções serverless compatíveis com Vercel (`api/health.ts`, `api/checkout/quote.ts`) compartilhando `src/services/checkout/quoteEngine.ts`
- **Banco e Autenticação**: Firebase Authentication (Google Sign-In) + Cloud Firestore + Regras de Segurança
- **Testes**: Vitest

## Execução Local

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Configure o arquivo `.env` a partir de `.env.example` (em AI Studio o `firebase-applet-config.json` já é provisionado automaticamente).
3. Inicie o servidor de desenvolvimento na porta `3000`:
   ```bash
   npm run dev
   ```
4. Execute verificação de tipos, lint e testes:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

## Publicação na Vercel

- `vercel.json` configura reescrita SPA mantendo `/api/*` roteado para as funções serverless (`api/health.ts` e `api/checkout/quote.ts`).
- Build command: `npm run build` | Output directory: `dist`.

## Documentação Adicional

- [Arquitetura e Módulos](docs/architecture/README.md)
- [Guia de Personalização por Cliente](docs/customization/README.md)
- [Instalação e Clonagem Independente](docs/installation/README.md)
- [Versionamento e Atualização Controlada](docs/updating/README.md)
