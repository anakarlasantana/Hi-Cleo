# Tarefas — FIX-017

- **T-1** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-2, CA-5 — wave: 1
  (`avaliarGuardaDeLoop()` com `origem`, `leadId` ou `userId+phone`; `pareceAutoResposta` importado; `try/catch` fail-open)
- **T-2** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-1 — wave: 2 (depende T-1)
  (chamada no topo de `handleSecretaryMessage`, antes do fluxo de prospecção/ativação/onboarding)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-6 — wave: 2 (depende T-1)
  (`donoPorTelefone` resolve uma vez; `const user = donoPorTelefone` no lugar do `findByPhone` posterior)
- **T-4** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-2 — wave: 2
  (remover o bloco inline de 27 linhas do caminho do cliente; substituir por `avaliarGuardaDeLoop`)
- **T-5** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-1, CA-3, CA-4 — wave: 3 (depende T-2)
  (3 testes: auto-resposta na secretary sem IA, repetição na secretary, mensagem legítima continua respondida)
- **T-6** — deploy + validação em produção — fronteira: teste — cobre: CA-1 — wave: 4 (depende T-5)
  (backend 410/410 verde; health 200; suíte completa)
