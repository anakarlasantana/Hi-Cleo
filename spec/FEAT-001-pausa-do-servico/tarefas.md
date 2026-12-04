# Tarefas — FEAT-001

> Pré-requisito: **FIX-018** (inbound do dono persistido no onboarding) — sem ele, pausar durante o
> onboarding perderia a mensagem do dono, violando o CA-4.

- **T-1** — escopo: `backend/src/shared/config/env.ts` — fronteira: produto — cobre: CA-1 — wave: 1
  (`SERVICO_PAUSADO: z.coerce.boolean().default(false)`)
- **T-2** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-2, CA-10 — wave: 2 (depende T-1)
  (`avaliarPausaDeAtendimento()` com `origem`; `warn` com `pausado: true`; fail-open como no loop-guard)
- **T-3** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-2, CA-4 — wave: 3 (depende T-2)
  (gate no caminho do cliente, após `updateLastInteraction` e antes da guarda de loop)
- **T-4** — escopo: `backend/src/modules/queue/message.processor.ts` — fronteira: produto — cobre: CA-3, CA-4 — wave: 3 (depende T-2, FIX-018)
  (gate no caminho do dono, após persistir o inbound)
- **T-5** — escopo: `backend/src/modules/payment/payment.controller.ts` — fronteira: produto — cobre: CA-5 — wave: 4
  (`503 { code: 'servico_pausado', message }` antes de chamar o adapter; `GET /price` e `GET /:id/status` continuam)
- **T-6** — escopo: `frontend/app/checkout/checkout-content.tsx` — fronteira: produto — cobre: CA-7 — wave: 4
  (modo vitrine: planos visíveis, formulário oculto, aviso de indisponibilidade; sem chamar `createPayment`)
- **T-7** — escopo: `frontend/app/page.tsx` — fronteira: produto — cobre: CA-7 — wave: 4
  (banner discreto no CTA apontando para a vitrine)
- **T-8** — escopo: `backend/src/modules/queue/pausa.test.ts` (novo) — fronteira: teste — cobre: CA-2, CA-3, CA-4 — wave: 5 (depende T-3, T-4)
  (flag on + cliente: lead criado, inbound salvo, 0 `sendText`; flag on + dono: 0 `sendText`, inbound salvo; flag off: regressão)
- **T-9** — escopo: `backend/src/modules/payment/payment.controller.test.ts` — fronteira: teste — cobre: CA-5, CA-6 — wave: 5 (depende T-5)
  (flag on: 503 no POST; flag on: webhook MP processa normalmente)
- **T-10** — escopo: deploy + verificação em produção — fronteira: teste — cobre: CA-7, CA-8, CA-9, CA-10 — wave: 6 (depende T-8, T-9)
  (ligar flag; `curl` 200 em `/`, `/termos`, `/health`; 503 em `POST /api/payments`; sessão `active`; log `pausado:true`)
- **T-11** — escopo: `docs/tecnico/operacao-pausa-atendimento.md` (novo) — fronteira: doc — cobre: CA-7, CA-9 — wave: 6
  (runbook: ligar, verificar, retomar, o que conferir depois — mensagens da janela e pagamentos aprovados)
- **T-12** — escopo: `spec/README.md` — fronteira: doc — cobre: — — wave: 6
  (registrar FEAT-001 na seção de capacidades operacionais)
