# WhatsApp — notificações de pedido e atendimento automático

O Pizza Suas envia atualizações do pedido no WhatsApp do cliente e responde
mensagens sozinho (cardápio, horários, entrega e status do pedido).

## Como funciona

```
Cliente faz o pedido (opt-in no checkout)
        │
        ▼
Admin muda o status no painel (Pedidos)
        │
        ▼
POST /api/whatsapp/notify  ──► provedor efetivo ──► WhatsApp do cliente
                                     │
        ┌────────────────────────────┴────────────────────────────┐
        │ Meta Cloud API (oficial)      Evolution API (QR code)  │
        └────────────────────────────┬────────────────────────────┘
                                     │
Cliente responde no WhatsApp ──► POST /api/whatsapp/webhook ──► resposta automática
```

- **Notificação por status** (só com opt-in LGPD marcado no checkout):
  | Status do pedido | Template / mensagem |
  |---|---|
  | `accepted` (aceito) | `pedido_confirmado` — nome, código, previsão |
  | `preparing` (em preparo) | `pedido_em_preparo` — nome, código |
  | `ready` (pronto) | `pedido_pronto` — nome, código, instrução (retirada/entrega) |
  | `out_for_delivery` (saiu) | `pedido_saiu_para_entrega` — nome, código, previsão |
  | `delivered` (entregue) | `pedido_entregue` — nome, código |
  | `cancelled` / `refused` | `pedido_cancelado` — nome, código |
  | `received` (recebido) | nada (a tela de confirmação do checkout já informa) |
- **Atendimento automático** no webhook: link de rastreio (`trk_...`) consulta
  o status do pedido; cardápio, horários e entrega respondem com dados reais
  da loja; o resto vai para o assistente Gemini (o mesmo do chatbot do site)
  quando `GEMINI_API_KEY` está configurado.

## Quem escolhe o provedor

A escolha é **do dono da loja, por loja**:

1. **Painel admin → Configurações → Endereço e contato → "Provedor do
   WhatsApp"**: `Meta oficial (Cloud API)` ou `Evolution API`. A troca vale
   na hora, sem redeploy.
2. **Sem escolha salva na loja**, vale o padrão do sistema, variável de
   ambiente `WHATSAPP_PROVIDER=meta|evolution` (padrão `meta`). O dono do
   sistema (Luis) define só esse padrão.

As credenciais dos dois provedores são do sistema (variáveis de ambiente no
Vercel); a escolha por loja só decide qual delas é usada.

## Caminho 1 — Meta oficial (Cloud API, recomendado)

Oficial, dentro das regras, sem risco de banimento do número. A Meta cobra
por conversa (modelo de preço por mensagem de utilidade — poucos centavos por
notificação; confira o preço atual no Gerenciador do WhatsApp).

### 1. Criar o app da Meta

1. Acesse [Meta for Developers](https://developers.facebook.com/) e crie um
   app do tipo **Business**.
2. Em **Adicionar produtos**, adicione **WhatsApp**.
3. Em **WhatsApp → Configuração da API**, anote:
   - **ID do número de telefone** → `WHATSAPP_PHONE_NUMBER_ID`
   - **ID da conta do WhatsApp Business** → `WHATSAPP_BUSINESS_ACCOUNT_ID`
4. O número de teste da Meta serve para o primeiro teste; para produção,
   registre o número real da loja (é preciso verificar a empresa no Meta
   Business e ter um número dedicado).

### 2. Token permanente (usuário de sistema)

O token temporário de 24h do painel não serve para produção:

1. Em **Meta Business Suite → Configurações → Usuários do sistema**, crie um
   usuário de sistema.
2. Dê a ele as permissões `whatsapp_business_messaging` e
   `whatsapp_business_management`.
3. Gere um token permanente → `WHATSAPP_TOKEN`.

### 3. Criar e aprovar os templates

Em **Gerenciador do WhatsApp → Modelos de mensagem**, crie os 6 templates
abaixo, categoria **UTILITY**, idioma **pt_BR**, com exatamente estes corpos
(os nomes e a ordem dos parâmetros precisam ser idênticos ao código em
`src/services/whatsapp/whatsappTemplates.ts`):

| Nome | Corpo |
|---|---|
| `pedido_confirmado` | Olá, {{1}}! Seu pedido {{2}} foi confirmado pela PIZZA SUAS e já entrou na fila de preparo. Previsão de ~{{3}} min. Acompanhe pelo site. |
| `pedido_em_preparo` | Olá, {{1}}! Seu pedido {{2}} já está sendo preparado no forno. 🍕 |
| `pedido_pronto` | Olá, {{1}}! Seu pedido {{2}} está pronto! {{3}} |
| `pedido_saiu_para_entrega` | Olá, {{1}}! Seu pedido {{2}} saiu para entrega. Previsão de ~{{3}} min. |
| `pedido_entregue` | Olá, {{1}}! Seu pedido {{2}} foi entregue. Bom apetite! 😋 |
| `pedido_cancelado` | Olá, {{1}}! Seu pedido {{2}} foi cancelado. Se precisar de ajuda, responda esta mensagem. |

Parâmetros: {{1}} = primeiro nome do cliente, {{2}} = código do pedido
(`PY-XXXXXX`), {{3}} = previsão em minutos (confirmado/saiu) ou instrução
de retirada/entrega (pronto). A aprovação da Meta leva de minutos a horas.

### 4. Configurar o webhook da Meta

Em **WhatsApp → Configuração → Webhook**:

- **URL de retorno**: `https://pizzaria-saas-zeta.vercel.app/api/whatsapp/webhook`
- **Token de verificação**: um valor secreto qualquer, ex.: gere um aleatório
  e use o mesmo em `WHATSAPP_VERIFY_TOKEN`.
- Inscreva-se no campo **`messages`**.
- Opcional (recomendado): configure o **segredo do app** e copie em
  `WHATSAPP_APP_SECRET` — o servidor valida a assinatura
  `X-Hub-Signature-256` de cada POST.

### 5. Variáveis no Vercel (projeto `pizzaria-saas`)

| Variável | Valor |
|---|---|
| `WHATSAPP_PROVIDER` | `meta` (padrão do sistema) |
| `WHATSAPP_TOKEN` | token permanente do usuário de sistema |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número de telefone |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | ID da conta do WhatsApp Business |
| `WHATSAPP_VERIFY_TOKEN` | mesmo token de verificação do webhook |
| `WHATSAPP_APP_SECRET` | (opcional) segredo do app Meta |

Marque as variáveis para **Production, Preview e Development** e faça um
redeploy.

## Caminho 2 — Evolution API (grátis, com risco)

A Evolution API é um gateway open-source que conecta um número por QR code
(igual ao WhatsApp Web). É grátis, mas **não é oficial**: o WhatsApp pode
banir o número por automação, sem aviso. Use por sua conta e risco.

### 1. Subir o servidor Evolution

Opções: Docker (`evoapicloud/evolution-api`, porta 8080, com PostgreSQL e
Redis) ou um template pronto (ex.: Railway). Anote a URL pública e a chave
global (`AUTHENTICATION_API_KEY`).

### 2. Criar a instância e conectar o número

```bash
curl -X POST "https://<sua-evolution>/instance/create" \
  -H "apikey: <AUTHENTICATION_API_KEY>" -H "Content-Type: application/json" \
  -d '{"instanceName": "pizzaria-suas"}'
```

```bash
curl -X GET "https://<sua-evolution>/instance/connect/pizzaria-suas" \
  -H "apikey: <AUTHENTICATION_API_KEY>"
```

Escaneie o QR code retornado no WhatsApp do número da loja
(**Configurações → Aparelhos conectados**).

### 3. Configurar o webhook da Evolution

No Evolution Manager (ou via API), configure o webhook da instância:

- **URL**: `https://pizzaria-saas-zeta.vercel.app/api/whatsapp/webhook`
- **Eventos**: `MESSAGES_UPSERT` (só ele é necessário)
- **Habilitado**: sim

Via API:

```bash
curl -X POST "https://<sua-evolution>/webhook/set/pizzaria-suas" \
  -H "apikey: <AUTHENTICATION_API_KEY>" -H "Content-Type: application/json" \
  -d '{"webhook": {"enabled": true, "url": "https://pizzaria-saas-zeta.vercel.app/api/whatsapp/webhook", "events": ["MESSAGES_UPSERT"]}}'
```

### 4. Variáveis no Vercel (projeto `pizzaria-saas`)

| Variável | Valor |
|---|---|
| `WHATSAPP_PROVIDER` | `evolution` (se quiser que seja o padrão do sistema) |
| `EVOLUTION_API_URL` | URL pública da Evolution, sem `/` no final |
| `EVOLUTION_API_KEY` | chave da instância (ou a global, se preferir) |
| `EVOLUTION_INSTANCE_NAME` | nome da instância (ex.: `pizzaria-suas`) |

### Diferenças para a Meta

- **Templates**: instâncias Baileys **não** suportam templates da Meta (o
  endpoint `/message/sendTemplate` só funciona em instâncias
  `WHATSAPP-BUSINESS`). Por isso, na Evolution, a notificação é enviada
  como mensagem de texto comum com o **mesmo conteúdo** do template (os
  parâmetros já substituídos). Não é preciso criar/aprovar templates.
- **Janela de 24h**: na Evolution não há a restrição de janela da Meta —
  texto livre pode ser enviado a qualquer momento.
- **Risco de banimento**: o número pode ser banido por automação. Evite
  enviar muitas mensagens em rajada.

## Como alternar entre os provedores

- **Por loja**: painel admin → Configurações → Endereço e contato →
  "Provedor do WhatsApp". Vale na hora, sem redeploy.
- **Padrão do sistema**: variável `WHATSAPP_PROVIDER` no Vercel (`meta` ou
  `evolution`) + redeploy. Vale para as lojas que não têm escolha salva.
- **Respostas a mensagens recebidas** não dependem dessa escolha: a resposta
  sai sempre pelo mesmo provedor que entregou a mensagem (o webhook detecta
  o formato Meta ou Evolution).

## Testando

### Sem nenhuma credencial (modo seguro)

Sem `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID` (Meta) ou
`EVOLUTION_API_URL`/`EVOLUTION_API_KEY`/`EVOLUTION_INSTANCE_NAME`
(Evolution), o endpoint `/api/whatsapp/notify` responde
`{ sent: false, reason: 'not_configured' }` e o pedido segue normalmente.
Nada é enviado e nada quebra. Os testes unitários cobrem essa lógica:

```bash
npm test -- tests/unit/whatsapp.test.ts
```

### Com a Meta configurada

1. Faça um pedido de teste no site com **seu** número e o opt-in marcado.
2. No painel admin, mude o status para **Aceito** → você recebe
   `pedido_confirmado` no WhatsApp.
3. Avance para **Em preparo** e **Saiu para entrega** e confira as mensagens.
4. Responda uma mensagem no WhatsApp (ex.: "qual o cardápio?") e confira a
   auto-resposta.

### Com a Evolution configurada

Mesmo roteiro, com a instância conectada (QR code escaneado). As mensagens
chegam como texto comum.

## Limitações conhecidas

- **Consulta de status por código**: o cliente que manda só `PY-XXXXXX` no
  WhatsApp recebe a instrução de colar o link de rastreio. Consultar por
  código exigiria uma credencial de servidor com leitura de pedidos (conta
  de serviço do Firebase), que ainda não existe no projeto. O link
  (`/rastrear/trk_...`) funciona porque o documento de rastreio tem leitura
  pública por token.
- **Janela de 24h (Meta)**: respostas de texto livre só funcionam dentro de
  24h da última mensagem do cliente. Fora da janela, só templates — por
  isso as notificações de pedido usam templates.
- **Dedupe do webhook**: a proteção contra resposta duplicada é em memória
  da instância serverless (até 500 IDs). Reenvios da Meta após um cold start
  podem gerar uma segunda resposta.
- **Assinatura do webhook (Meta)**: só é validada em produção (Vercel),
  onde o corpo chega cru. Em dev local o Express já parseia o corpo e a
  validação é ignorada com aviso no log.

## LGPD e privacidade

- O checkbox **"Quero receber atualizações do pedido no WhatsApp"** aparece
  no passo 1 do checkout, marcado por padrão. O valor é salvo no pedido
  (`whatsappOptIn`) e o envio só acontece quando é `true`. Pedidos antigos
  (sem o campo) são tratados como sem opt-in.
- Telefones nunca vão para os logs por inteiro (só os 4 últimos dígitos).
- Nenhum dado do pedido é enviado à Meta/Evolution além do necessário para
  a mensagem (nome, código, previsão).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/services/whatsapp/whatsappTemplates.ts` | Telefones, templates, textos e interpretação de mensagens (puro, testado) |
| `src/services/whatsapp/whatsappProviders.ts` | Abstração de provedor (Meta + Evolution) e resolução da escolha |
| `src/services/whatsapp/whatsappNotifyService.ts` | Cliente: painel admin chama `/api/whatsapp/notify` |
| `api/whatsapp/notify.ts` | Endpoint de notificação por status (auth de admin) |
| `api/whatsapp/webhook.ts` | Webhook de recebimento (Meta + Evolution) e auto-respostas |
| `api/whatsapp/lib.ts` | Leituras do Firestore via REST para os endpoints |
| `tests/unit/whatsapp.test.ts` | Testes unitários da integração |
| `src/types/domain.ts` (`Order.whatsappOptIn`, `StoreSettings.whatsappProvider`) | Opt-in do pedido e escolha do provedor da loja |
| `firestore.rules` | Permite os novos campos nos documentos |
