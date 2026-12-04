---
id: FIX-005
titulo: Follow-up nunca acompanha clientes
persona: cliente (dono do negocio)
prioridade: CRITICA
origem: "05/12/2026, monitorando a conta santanaanakala@gmail.com em producao: follow_ups = 0 depois de 20 mensagens e 4 inbound. O unico registro em leads e a propria dona (phone 558591870847) com last_interaction NULL. Causa dupla em follow-up.repository.ts: (1) `lt(leads.lastInteraction, threshold)` descarta a linha porque em SQL NULL < timestamp avalia como NULL, nao TRUE -- todo lead sem interacao fica invisivel, que e o estado de um lead recem-criado; (2) `as unknown as Lead[]` entrega camelCase num port snake_case (mesma classe do FIX-001). Efeito: a proposta central do produto ('nao perca cliente por esquecimento') nao funciona."
estado: corrigido
legacy: true
---

## História

Como dono do negócio, quero ser **avisado quando um cliente ficou sem resposta além do tempo
configurado**, para não perder a venda por esquecimento — hoje a Cleo simplesmente não acompanha.

## Regras de negócio

- **NULL significa "nunca respondido" e precisa entrar na varredura.** Um lead criado no primeiro
  contato não tem `last_interaction`; ignorá-lo é ignorar exatamente o caso mais crítico.
- **Responder tira o lead da lista.** Se `last_interaction` é recente, não há o que cobrar.
- **Só `new` e `hot`.** `cold` e `not_interested` não geram cobrança (o dono já classificou).
- **O cron precisa dizer o que fez.** Sem log de "varri N, alertei M" não dá para distinguir
  "não havia clientes" de "o cron não rodou" — foi o que mascarou este bug.
- **O repository mapeia explicitamente.** O `.harness/instructions.md` proíbe `as unknown as Type`;
  sem o mapa, `last_interaction` chega `undefined` e a mensagem sai sem contexto.
- **Janela de envio respeitada.** Alerta de follow-up é proativo: vale o mesmo cuidado anti-ban do
  resto (`WA_PROACTIVE_*`, somente 8h-20h).

## Critérios de aceite

- **CA-1** — `findStale` shall incluir leads com `last_interaction IS NULL`, tratando-os como
  "nunca respondido" (equivalente a infinitamente antigo).
  prova: `unit:src/modules/follow-up/follow-up.repository.test.ts`
- **CA-2** — `findStale` shall continuar excluindo leads com interação **dentro** de `staleHours`.
  prova: `unit:follow-up.repository.test.ts`
- **CA-3** — `findStale` shall continuar excluindo `status` diferente de `new`/`hot`.
  prova: `unit:follow-up.repository.test.ts`
- **CA-4** — O repository shall mapear camelCase→snake_case (método `toLead()`), sem
  `as unknown as Lead[]`.
  prova: `unit:follow-up.repository.test.ts` — `last_interaction` e `user_id` preenchidos
- **CA-5** — O cron shall registrar quantos leads varreu, quantos qualificaram e quantos alertou,
  mesmo quando o número for zero.
  prova: `unit:src/modules/follow-up/follow-up.cron.test.ts` + `manual:logs do cron`
- **CA-6** — Um lead criado agora com `last_interaction = NULL` e `staleHours = 48` shall **não**
  alertar imediatamente (o relógio começa em `created_at`), e sim depois de 48h.
  prova: `unit:follow-up.repository.test.ts`
- **CA-7** — Em produção, após a correção, `follow_ups` shall deixar de ser 0 quando existir lead
  qualificado.
  prova: `manual:select count(*) from follow_ups`

## Não-objetivos

- Não muda a política anti-ban nem a janela de envio.
- Não altera o texto do alerta além de incluir contagem e nomes.
- Não corrige o lead do próprio dono (é FIX-006).
- Não resolve os outros casts (FIX-007).
