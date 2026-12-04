# Tarefas — FIX-018

- **T-1** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-1, CA-2 — wave: 1
  (subir `messageRepo.save(ownerLead.id, text, 'inbound')` para logo após criar `ownerLead`; remover a gravação da linha ~383)
- **T-2** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-1, CA-2, CA-3 — wave: 2 (depende T-1)
  (3 testes: onboarding grava inbound; caminho completo grava 1× só; histórico fica bilateral)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.test.ts` — fronteira: teste — cobre: CA-4 — wave: 2 (depende T-1)
  (3 mensagens idênticas durante onboarding → silenciado por `repeticao`)
- **T-4** — escopo: `backend` (suíte) — fronteira: teste — cobre: CA-5 — wave: 3 (depende T-2, T-3)
  (suíte completa verde, sem regressão de onboarding)
