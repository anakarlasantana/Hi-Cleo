---
id: FIX-004
titulo: Fallback de IA (Groq) com credencial invalida e invisivel ate falhar
persona: operadora
prioridade: MEDIA
origem: "04/12/2026, durante o onboarding real. O log registrou 7 falhas em 30 min: {\"module\":\"ai-fallback\",\"provider\":\"Groq\",\"message\":\"401 Invalid API Key\",\"code\":\"invalid_api_key\"}. O fluxo nao quebrou porque o Gemini (primario) respondeu 200, mas o fallback estava morto e ninguem sabia: nenhum alerta, nenhum health check, nenhum aviso no boot. Se o Gemini falhasse, a Cleo ficaria muda sem sinal previo. Verificado direto: api.groq.com -> 401 com a chave do .env; generativelanguage.googleapis.com -> 200."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **saber no boot e no health check que um provider de IA está com credencial
inválida**, para corrigir antes de o Gemini falhar e a Cleo parar de responder sem aviso.

## Regras de negócio

- **Provider configurado ≠ provider funcionando.** A chave pode estar expirada/revogada e o sistema
  só descobre no momento em que precisa dela — que é o pior momento.
- **A cadeia de fallback só tem valor se cada elo funcionar.** Um fallback morto dá falsa sensação de
  resiliência: `limites-ia.md` assume "Groq → DeepSeek → Gemini" e na prática havia só Gemini.
- **Falha de provider não pode derrubar o atendimento.** O `AiFallbackAdapter` já tenta o próximo —
  isso está correto e não muda.
- **Visibilidade sem vazar segredo.** O health pode dizer *qual* provider está configurado/ok, nunca
  o valor da chave nem o corpo do erro com dados sensíveis.
- **Chave errada é corrigível pela operação.** O código não pode consertar a credencial; ele pode
  **avisar** e **não esconder**.

## Critérios de aceite

- **CA-1** — No boot, o backend shall registrar em log **quais** providers de IA estão configurados
  (chave presente) — sem expor a chave.
  prova: `unit:src/modules/ai/ai-providers-status.test.ts` + `manual:docker compose logs backend | grep ai`
- **CA-2** — `GET /health` shall expor o status de configuração dos providers de IA
  (ex.: `{ ai: { gemini: "configured", groq: "configured", deepseek: "absent" } }`), sem valores de chave.
  prova: `manual:curl /health | jq .ai`
- **CA-3** — Quando um provider responder `401/403`, o `ai-fallback` shall logar em nível `warn` com
  `provider` e `status`, sem repetir o corpo inteiro do erro a cada tentativa.
  prova: `unit:src/modules/ai/adapters/ai-fallback.adapter.test.ts`
- **CA-4** — `.env.example` shall documentar que uma chave inválida **não** impede o boot (só degrada),
  e como verificar cada provider.
  prova: `manual:grep -A3 'GROQ_API_KEY' .env.example`
- **CA-5** — A ação operacional (trocar a chave) shall estar registrada com o comando de verificação.
  prova: `manual:node -e "fetch('https://api.groq.com/openai/v1/models',{headers:{Authorization:'Bearer '+process.env.GROQ_API_KEY}}).then(r=>console.log(r.status))"` → 200

## Não-objetivos

- Não troca o provider primário (Gemini continua).
- Não implementa rotação automática de chave.
- Não faz health check com chamada de rede a cada request (custo/latência).
- Não bloqueia o boot por causa de um provider opcional.
