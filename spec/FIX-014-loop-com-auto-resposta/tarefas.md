# Tarefas — FIX-014

- **T-1** — escopo: `backend/src/modules/queue/loop-guard.ts` (novo) — fronteira: produto — cobre: CA-1, CA-2 — wave: 1
  (`PADROES_AUTO_RESPOSTA` com 9 padrões; `pareceAutoResposta`; `repeticaoSuspeita`; `deveSilenciarContato`; tudo puro)
- **T-2** — escopo: `backend/src/modules/queue/loop-guard.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-2, CA-5 — wave: 1
  (frase real de produção, 8 variantes, 3/2 iguais, fora da janela, texto humano)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-3, CA-4, CA-6 — wave: 2 (depende T-1)
  (guarda antes de gerar resposta no caminho do cliente; `warn` com `motivo`; `try/catch` fail-open)
- **T-4** — escopo: deploy + validação em produção — fronteira: teste — cobre: CA-3 — wave: 3 (depende T-3)
  (replay da frase real → silenciado em 48 ms; `{"motivo":"auto-resposta"}` e `{"motivo":"repeticao"}` no log)
- **T-5** — escopo: `spec/FIX-017-...` — fronteira: doc — cobre: CA-3 — wave: 1
  (registrar que o caminho do dono ficou descoberto — corrigido no FIX-017)
