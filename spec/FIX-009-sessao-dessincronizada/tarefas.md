# Tarefas — FIX-009

- **T-1** — escopo: `backend/src/modules/connection-monitor/connection-monitor.port.ts` — fronteira: produto — cobre: CA-3 — wave: 1
  (`listAllSessions()` no port, separado de `listActiveSessions()`)
- **T-2** — escopo: `backend/src/modules/connection-monitor/connection-monitor.cron.ts` — fronteira: produto — cobre: CA-1, CA-2, CA-4 — wave: 2 (depende T-1)
  (`decidirReconciliacao()` puro; iterar todas as sessões; log `{verificadas, reativadas}`)
- **T-3** — escopo: `backend/src/modules/connection-monitor/reconciliacao.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-2, CA-5 — wave: 2
  (5 testes: open+disconnected reativa, close+active marca queda, open+active não faz nada, close+disconnected não faz nada, idempotência)
- **T-4** — escopo: deploy + sessão real — fronteira: teste — cobre: CA-6 — wave: 3 (depende T-2)
  (reativar `whatsapp_sessions` em produção; confirmar `{verificadas:1, reativadas:0}` estável e 0 descartes)
