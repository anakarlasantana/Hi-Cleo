# Tarefas — FIX-008

- **T-1** — escopo: `backend/src/modules/onboarding/onboarding.service.ts` — fronteira: produto — cobre: CA-1 — wave: 1
  (`saveBusinessProfileAndRules` grava name/type/services separados; `negocioUtilizavel()`)
- **T-2** — escopo: `backend/src/modules/activation/business-mapping.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-2 — wave: 1
  (3 campos distintos; placeholder rejeitado campo a campo)
- **T-3** — escopo: `backend/src/modules/activation/activation.service.ts` — fronteira: produto — cobre: CA-2 — wave: 1
  (cast `as unknown as Business` → mapper explícito)
- **T-4** — escopo: `scripts/saneamento-dados-teste.sh` — fronteira: operação — cobre: CA-3 — wave: 2
  (`--apply` descola businesses com name/type/services idênticos)
