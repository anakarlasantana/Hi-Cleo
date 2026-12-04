# Tarefas — FIX-015

- **T-1** — escopo: `frontend/app/ativacao/activation-content.tsx` — fronteira: produto — cobre: CA-1 — wave: 1
  (`activationMessage` com colchetes; link do WhatsApp já usa `encodeURIComponent`)
- **T-2** — escopo: `frontend/app/ativacao/activation-steps.tsx` — fronteira: produto — cobre: CA-1, CA-2, CA-4 — wave: 1
  (rótulos entre colchetes; instrução de apagar; bloco de aviso sobre saudação/ausência)
- **T-3** — escopo: `backend/src/modules/activation/activation.controller.ts` — fronteira: produto — cobre: CA-1 — wave: 1
  (`message_template` com colchetes — é o texto que o frontend consome)
- **T-4** — escopo: `backend/src/modules/onboarding/onboarding.service.ts` — fronteira: produto — cobre: CA-3 — wave: 2
  (`PLACEHOLDER_RE` aceita `[]`, `()`, `<>` como delimitadores)
- **T-5** — escopo: `backend/src/modules/onboarding/nome-utilizavel.test.ts` — fronteira: teste — cobre: CA-3 — wave: 2 (depende T-4)
  (10 casos novos: `[seu nome]`, `[Seu Nome]`, `[seu negócio]`, `[serviços]`, `(seu nome)`, `<seu nome>`, com espaços; 44 testes no arquivo)
