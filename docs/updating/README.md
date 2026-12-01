# Versionamento e Atualização Controlada

O produto-base usa versionamento semântico via tags Git e registro em `src/config/version.ts` (`BASE_VERSION` e `CLIENT_VERSION`).

## Processo Seguro de Atualização

Nunca sobrescreva instalações personalizadas automaticamente. Siga as etapas:

1. **Criar backup e branch de atualização**:
   ```bash
   git checkout -b chore/update-base-vX.Y.Z
   ```
2. **Consultar versão atual** da instalação em `src/config/version.ts` e comparar alterações com o produto-base:
   ```bash
   git fetch upstream
   git diff v1.0.0..upstream/vX.Y.Z -- src/core src/utils src/services
   ```
3. **Preservar camadas do cliente**:
   - Não sobrescrever `src/config/*`, `src/customization/*`, `firebase-applet-config.json` ou módulos exclusivos do cliente.
4. **Aplicar melhorias compatíveis** no Core/Módulos e revisar eventuais mudanças em `firebase-blueprint.json` e `firestore.rules`.
5. **Validar antes de publicar**:
   ```bash
   npm run lint
   npm test
   npm run build
   ```
6. Atualizar `BASE_VERSION` em `.env` / `src/config/version.ts` e registrar a mudança no histórico do cliente.
