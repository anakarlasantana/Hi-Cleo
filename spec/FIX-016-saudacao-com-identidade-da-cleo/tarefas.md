# Tarefas — FIX-016

- **T-1** — escopo: `backend/src/modules/ai/nodes/generate-client-reply.ts` — fronteira: produto — cobre: CA-1, CA-2, CA-3 — wave: 1
  (`buildFallbackReply` exportado; três tons citam "Cleo"; `nomeDoNegocio()` recusa placeholder/telefone e omite)
- **T-2** — escopo: `backend/src/modules/ai/nodes/saudacao-cle.test.ts` (novo) — fronteira: teste — cobre: CA-1, CA-2, CA-3 — wave: 1
  (3 variantes contêm "Cleo"; nome válido aparece; "Seu Nome", "[seu nome]" e telefone são omitidos)
- **T-3** — deploy + validação em produção — fronteira: teste — cobre: CA-4 — wave: 2 (depende T-1)
  (mensagem real de outro celular → resposta com "Sou a Cleo")
