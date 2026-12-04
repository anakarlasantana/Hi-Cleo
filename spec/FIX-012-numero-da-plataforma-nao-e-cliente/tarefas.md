# Tarefas — FIX-012

- **T-1** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-1, CA-2 — wave: 1
  (guard `normalizePhone(phone) === normalizePhone(env.SECRETARY_PHONE)` antes de `findOrCreate`, com `warn`)
- **T-2** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-3, CA-4 — wave: 1
  (renomear `withoutOwnerLead` → `semContatosDaPlataforma`; `Set` com dono + `SECRETARY_PHONE`; 5 call sites)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-1, CA-2, CA-5 — wave: 2 (depende T-1)
  (3 testes: número da Cleo não cria lead, tolera `+55 85 9791-4065`, cliente comum continua passando; `SECRETARY_PHONE` no mock de env)
- **T-4** — escopo: produção — fronteira: operação — cobre: CA-1 — wave: 3 (depende T-1)
  (remover o lead `558597914065`; exige `messages` antes por FK — ver FIX-013)
