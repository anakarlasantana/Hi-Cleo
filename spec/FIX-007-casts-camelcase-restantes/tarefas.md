# Tarefas — FIX-007

- **T-1** — escopo: `backend/src/modules/messages/messages.repository.ts` — fronteira: produto — cobre: CA-1, CA-2 — wave: 1 ✅
  (`toMessage()` mapeia id, lead_id, text, direction, timestamp + campos de mídia)
- **T-2** — escopo: `backend/src/modules/messages/messages.mapping.test.ts` (novo) — fronteira: teste — cobre: CA-3 — wave: 1 ✅
  (cada campo camelCase → snake_case; mídia deixa de ser undefined)
- **T-3** — escopo: `backend/src/modules/cancellation/cancellation.repository.ts` — fronteira: produto — cobre: CA-1 — wave: 2 ✅
  (`toCancellation()` + `toUserSubscription()`; 5 casts)
- **T-4** — escopo: `backend/src/modules/rules/rules.repository.ts` — fronteira: produto — cobre: CA-1 — wave: 2 ✅
  (`toRule()`; 2 casts)
- **T-5** — escopo: `backend/src/modules/onboarding/onboarding.repository.ts` — fronteira: produto — cobre: CA-1 — wave: 2 ✅
  (`toOnboardingState()`; 1 cast)
- **T-6** — escopo: `backend/src/modules/invites/invites.repository.ts` — fronteira: produto — cobre: CA-1 — wave: 3 ✅
  (`toInvite()`; 3 casts; exige teste de token antes)
- **T-7** — escopo: `backend/src/modules/webhooks/webhooks.controller.ts` — fronteira: produto — cobre: CA-1 — wave: 3 ✅
  (tipar `MensagemEvolution` com o shape real da v2 — relacionado ao BUG-004)
- **T-8** — escopo: `backend/src` (verificação) — fronteira: teste — cobre: CA-2 — wave: 4 (depende T-3..T-7) ✅
  (`grep 'as unknown as'` fora de testes → 0 ocorrências)
