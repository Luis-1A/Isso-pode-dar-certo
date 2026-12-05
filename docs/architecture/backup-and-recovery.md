# Estratégia de Backup, Versionamento e Recuperação — PIZZA SUAS

Este documento descreve os mecanismos de proteção, versionamento e recuperação de desastres do projeto **PIZZA SUAS**.

---

## 1. Camadas de proteção já integradas no sistema

1. **Rascunho isolado (`siteDrafts/main`)**
   - Alterações feitas na aba **Personalizar meu site** (`/admin/personalizar`) podem ser salvas em rascunho e pré-visualizadas sem impactar o site público (`storeSettings/public`).
   - O proprietário pode descartar o rascunho a qualquer momento para retornar exatamente ao conteúdo publicado.

2. **Histórico imutável de versões publicadas (`siteVersions/{versionId}`)**
   - Toda publicação executa uma transação atômica no Firestore que:
     - valida os dados no servidor (`POST /api/site/validate`);
     - verifica controle de concorrência otimista (`publishedVersion`);
     - grava o snapshot completo da nova versão na coleção imutável `siteVersions` (`update, delete: if false` nas regras do Firestore);
     - atualiza `storeSettings/public` e marca `siteDrafts/main` como sincronizado.
   - Caso uma publicação indesejada aconteça, o proprietário restaura qualquer versão anterior em 1 clique pela aba **Versões e Auditoria**.

3. **Trilha de auditoria imutável (`auditLogs/{logId}`)**
   - Registra autor (`actorUid`, `actorEmail`), ação, resumo antes/depois e horário do servidor (`createdAt`).
   - Atualizações e exclusões são bloqueadas em `firestore.rules`.

4. **Imutabilidade de pedidos e resumos mensais**
   - Cada pedido grava snapshots congelados dos itens, preços, adicionais e taxas no momento da compra. Alterações futuras no cardápio não modificam pedidos antigos.
   - A consolidação financeira (`monthlyRevenueSummaries/{YYYY-MM}`) preserva os totais mensais mesmo após a limpeza automática de pedidos encerrados há mais de 7 dias.

---

## 2. Backup programado completo do Firestore (Infraestrutura)

Para recuperação de desastre em nível de banco de dados (incluindo pedidos, clientes, cupons, categorias e produtos), recomenda-se manter exportação gerenciada diária do Cloud Firestore para um bucket dedicado no Cloud Storage com retenção e controle de acesso restrito.

### Pré-requisitos
- Bucket dedicado de backup (ex.: `gs://copper-imprint-pgtt6-firestore-backups`) com versionamento e ciclo de vida configurados.
- Banco Firestore do projeto: `ai-studio-issopodedarcerto-b0ece0ec-646a-4444-b562-9d4ee926540d`.

### Exportação manual ou agendada via Cloud Scheduler / CLI
```bash
gcloud firestore export gs://copper-imprint-pgtt6-firestore-backups/$(date +%Y-%m-%d) \
  --project=copper-imprint-pgtt6 \
  --database=ai-studio-issopodedarcerto-b0ece0ec-646a-4444-b562-9d4ee926540d
```

### Política sugerida de retenção
- **Diário:** manter últimos **30 dias** no bucket de backup.
- **Mensal (dia 1):** manter últimos **12 meses** em classe Nearline/Coldline.

---

## 3. Procedimento de restauração

### Caso A — Erro visual, de texto, horários ou aparência do site
1. Acesse `/admin/personalizar` → aba **Versões e Auditoria**.
2. Localize a versão estável anterior (`v1`, `v2`, etc.).
3. Clique em **Restaurar esta versão** e confirme.
4. O site público volta imediatamente ao estado anterior sem perda de pedidos ou alteração de banco.

### Caso B — Recuperação completa do Firestore a partir de exportação
1. Valide qual prefixo de exportação deseja restaurar no bucket (`gcloud storage ls gs://...`).
2. Comunique janela de manutenção caso haja pedidos em andamento.
3. Execute a importação controlada:
```bash
gcloud firestore import gs://copper-imprint-pgtt6-firestore-backups/AAAA-MM-DD \
  --project=copper-imprint-pgtt6 \
  --database=ai-studio-issopodedarcerto-b0ece0ec-646a-4444-b562-9d4ee926540d
```
4. Após concluir, valide:
   - leitura de `storeSettings/public`, `categories` e `products`;
   - envio de cotação de teste em `POST /api/checkout/quote`;
   - reimplantação das regras de segurança (`firestore.rules` e `storage.rules`), se necessário.

### Rotina recomendada de validação
- Realizar trimestralmente um teste de restauração em ambiente/banco separado para confirmar integridade das exportações.
