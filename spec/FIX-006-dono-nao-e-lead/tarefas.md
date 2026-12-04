# Tarefas — FIX-006

- **T-1** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-1, CA-2 — wave: 1
  (`semContatosDaPlataforma()` com `normalizePhone`; aplicar nos 5 pontos de listagem)
- **T-2** — escopo: `backend/src/modules/follow-up/remover-lead-do-dono.test.ts` (novo) — fronteira: teste — cobre: CA-1 — wave: 1
  (lead do dono não entra no alerta; cliente comum continua entrando)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-2 — wave: 1
  (teste existente `does not treat the owner as a client lead`)
