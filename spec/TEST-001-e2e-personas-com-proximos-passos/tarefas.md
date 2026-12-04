# Tarefas — TEST-001

- **T-1** — escopo: `tests/e2e-quality/personas.json` — fronteira: teste — cobre: CA-1 — wave: 1 ✅
  (19 personas com `expectativaProximoPasso`; 2 do caminho do dono)
- **T-2** — escopo: `backend/src/modules/quality/quality-rules.ts` (novo) — fronteira: produto — cobre: CA-3 — wave: 1 ✅
  (`encontrarPlaceholders`, `temProximoPasso`, `avaliarResposta`, `validarPersona`)
- **T-3** — escopo: `backend/src/modules/quality/quality-rules.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-3 — wave: 1 ✅
  (18 testes, incluindo leitura real de `personas.json`)
- **T-4** ✅ — escopo: `tests/e2e-quality/judge.ts` — fronteira: test-ai — cobre: CA-2, CA-7 — wave: 2 ⏳
  (4 dimensões: clareza, proximoPasso, tom, naoInvencao; usar quality-rules como pré-filtro; relatório por persona)
- **T-5** ⏳ — escopo: `tests/e2e-quality/cenarios/` — fronteira: teste — cobre: CA-4, CA-5, CA-6 — wave: 2 ⏳
  (`dono-onboarding`, `follow-up-estagnado`, `dono-consulta-clientes`)
- **T-6** ⏳ — escopo: execução do harness — fronteira: teste — cobre: CA-8 — wave: 3 ⏳
  (rodar sem WhatsApp conectado; registrar as 4 notas por persona)
