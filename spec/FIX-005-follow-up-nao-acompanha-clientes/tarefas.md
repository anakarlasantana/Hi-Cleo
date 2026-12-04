# Tarefas — FIX-005

- **T-1** — escopo: `backend/src/modules/follow-up/follow-up.repository.ts` — fronteira: produto — cobre: CA-1, CA-2 — wave: 1
  (`or(isNull(lastInteraction), and(lt(lastInteraction), lt(createdAt)))`; `toLead()` no lugar do cast; `logger.info` com o resumo da varredura)
- **T-2** — escopo: `backend/src/modules/follow-up/follow-up.repository.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-2 — wave: 1
  (captura o `where` e verifica `IS NULL` + `OR`; mesma técnica para `created_at`)
- **T-3** — deploy + validação em produção — fronteira: teste — cobre: CA-3 — wave: 2 (depende T-1)
  (log `varri N, M qualificado(s), K alerta(s)`; `M > 0` quando houver lead frio)
