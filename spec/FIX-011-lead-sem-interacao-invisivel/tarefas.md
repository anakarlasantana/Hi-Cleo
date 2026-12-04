# Tarefas — FIX-011

- **T-1** — escopo: `backend/src/modules/leads/leads.repository.ts` — fronteira: produto — cobre: CA-1, CA-2, CA-3, CA-4 — wave: 1
  (`or(isNull(...), and(lt(lastInteraction), lt(createdAt)))`; importar `or`; comentário com a semântica)
- **T-2** — escopo: `backend/src/modules/leads/leads.repository.test.ts` (novo) — fronteira: teste — cobre: CA-1..CA-4 — wave: 1
  (4 testes sobre o SQL montado: `is null` + `or`, `created_at` presente, 2+ `<`, closed/lost fora, limiar de 1h)
- **T-3** — escopo: `spec/FIX-011-.../requisito.md` — fronteira: doc — cobre: CA-5 — wave: 1
  (registrar a definição do dono e por que 48h é o limiar)
