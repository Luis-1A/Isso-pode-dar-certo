# Arquitetura do Produto-Base

O sistema é dividido em três camadas estritamente separadas:

1. **Core (`src/core/`, `src/services/`, `src/schemas/`, `src/utils/`)**:
   - Autenticação (`AuthProvider`), tratamento estruturado de erros (`handleFirestoreError` e `ErrorBoundary`), engine de preços (`src/utils/pricing.ts`), registro de módulos (`src/core/modules/registry.ts`) e serviços Firestore desacoplados (`src/services/*`).
   - Nenhum componente visual importa `firebase/firestore` diretamente.

2. **Configuração (`src/config/`)**:
   - `brand.ts`: nome comercial, textos institucionais, logotipo e canais.
   - `appearance.ts`: tokens de cores, fontes, variantes de card e preferências de movimento.
   - `features.ts`: habilita ou desabilita módulos opcionais.
   - `business.ts`: horários, taxas por bairro, pedido mínimo e pagamentos.
   - `navigation.ts`: links públicos e administrativos vinculados a `moduleId`.
   - `version.ts`: rastreia `BASE_VERSION` e `CLIENT_VERSION`.

3. **Módulos e Customização (`src/modules/` e `src/customization/`)**:
   - Módulos carregados sob demanda (`React.lazy`) e protegidos por `ModuleRouteGuard`.
   - `CustomizationProvider` permite substituir componentes-chave (como `ProductCard`) respeitando interfaces TypeScript do contrato.

## Segurança

- O arquivo `firebase-blueprint.json` define todas as entidades e coleções.
- O arquivo `firestore.rules` implementa default-deny global, validação de schema/tamanhos em todas as escritas, isolamento de PII (`users/{uid}/private/profile`), projeção pública sem PII em `orderTracking/{trackingToken}` e autorização administrativa via `admins/{uid}` + email verificado.
- O endpoint `POST /api/checkout/quote` recalcula valores, regras de múltiplos sabores, cupons, pedido mínimo e taxas no servidor antes da persistência do pedido.
