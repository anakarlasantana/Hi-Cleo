# Tarefas — FIX-010

- **T-1** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-1, CA-2, CA-3, CA-4 — wave: 1
  (substituir `if (!session) return` por `warn` com `{module, instance}` + texto acionável)
- **T-2** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-4 — wave: 1
  (teste existente `ignores messages for unknown instances` continua passando: sem exceção)
- **T-3** — escopo: `spec/FIX-010-.../requisito.md` — fronteira: doc — cobre: CA-3 — wave: 1
  (registrar que o conteúdo da mensagem não é logado)
