# Especificação de Segurança Firestore (Phase 0 — Payload-First TDD)

## 1. Invariantes de Dados

1. **Default-Deny Global**: Nenhuma leitura ou escrita fora das coleções declaradas em `firebase-blueprint.json` é permitida.
2. **Isolamento de PII**: Dados pessoais (`email`, `phone`, `addresses`) residem em `users/{userId}/private/profile` ou em `orders/{orderId}` (acessíveis apenas pelo dono `userId == request.auth.uid` ou por `isAdmin()`). A projeção pública `orderTracking/{trackingToken}` nunca contém PII e não permite `list`.
3. **Atomicidade Pedido + Rastreamento**: Um documento em `orders/{orderId}` só pode ser criado no mesmo batch atômico que seu documento correspondente em `orderTracking/{trackingToken}` (`existsAfter`), com `status == 'received'` e `createdAt == request.time`.
4. **Bloqueio de Auto-Promoção e Claims Falsas**: Usuários comuns não podem criar ou alterar registros em `admins/{uid}`, nem injetar `role` em `users/{userId}`.
5. **Estados Terminais Protegidos**: Pedidos em estado terminal (`delivered`, `refused`, `cancelled`) não podem ser alterados por clientes; apenas `isAdmin()` pode corrigir estados excepcionais.
6. **Master Gate em Subcoleções**: Mensagens em `orderChats/{orderId}/messages/{messageId}` consultam `orders/{orderId}` via `get()` para garantir que o remetente é dono do pedido ou administrador.
7. **Isolamento de Rascunhos e Versões**: Documentos em `siteDrafts/{draftId}` e `siteVersions/{versionId}` são restritos exclusivamente ao proprietário autenticado (`isAdmin()`). Visitantes só podem ler `storeSettings/public`.
8. **Imutabilidade de Histórico e Auditoria**: `siteVersions` e `auditLogs` não permitem `update` nem `delete` por clientes, garantindo trilha confiável e recuperação segura.
9. **Limites Comerciais e Paleta Segura**: `storeSettings` valida limites numéricos (`deliveryFee <= 150`, `minOrderValue <= 500`, `estimatedMinutes` entre 5 e 180), temas permitidos e formato hexadecimal de cores, bloqueando injeção de scripts ou valores fora de faixa.

## 2. Payloads Adversariais ("Dirty Dozen")

1. **Shadow Field Injection on Order**: `orders/ord-1` com campo extra `isPaid: true` → `PERMISSION_DENIED` (`keys().hasOnly(...)`).
2. **UID Spoofing on Order Create**: `orders/ord-2` com `userId: "victim-uid"` autenticado como `"attacker-uid"` → `PERMISSION_DENIED`.
3. **Status Bypass on Order Create**: `orders/ord-3` criado já com `status: "delivered"` → `PERMISSION_DENIED`.
4. **Orphaned Order Without Tracking**: Criação de `orders/ord-4` sem criação atômica de `orderTracking/{trackingToken}` → `PERMISSION_DENIED` (`existsAfter`).
5. **Client Timestamp Forgery**: `orders/ord-5` com `createdAt` no passado/futuro diferente de `request.time` → `PERMISSION_DENIED`.
6. **ID Poisoning (1.5KB ID)**: Documento com ID contendo 1500 caracteres ou `/` → `PERMISSION_DENIED` (`isValidId`).
7. **PII Read by Another User**: Leitura de `users/victim/private/profile` ou `orders/victimOrder` por usuário não-dono → `PERMISSION_DENIED`.
8. **Open List Query on Orders**: `list` na coleção `orders` sem filtro `where('userId', '==', uid)` por usuário comum → `PERMISSION_DENIED`.
9. **Terminal State Mutation by Customer**: Cliente tentando atualizar pedido já `delivered` para `cancelled` → `PERMISSION_DENIED`.
10. **Admin Self-Escalation**: Usuário comum tentando escrever em `admins/{uid}` → `PERMISSION_DENIED`.
11. **Unverified Email Spoof**: Token com email do proprietário mas `email_verified: false` tentando acessar painel admin → `PERMISSION_DENIED`.
12. **Audit Log & Site Version Tampering**: Tentativa de `update` ou `delete` em `auditLogs/{logId}` ou `siteVersions/{versionId}`, ou escrita de visitante em `siteDrafts/main` / `storeSettings/public` → `PERMISSION_DENIED`.
