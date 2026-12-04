---
id: FIX-007
titulo: Eliminar os casts camelCase restantes nos repositories
persona: operadora
prioridade: MEDIA
origem: "05/12/2026, na revisao do FIX-001: grep 'as unknown as' em backend/src (sem testes) ainda encontra 12 ocorrencias -- cancellation (5: Cancellation, UserSubscription), invites (3: Invite, Invite[]) e follow-up (1: Lead[]) -- alem do que originou os FIX-001 e o Business. O .harness/instructions.md proibe o cast: Drizzle devolve camelCase e os ports usam snake_case, entao cada ocorrencia pode entregar campos undefined sem o TypeScript reclamar."
estado: corrigido
legacy: true
---

## História

Como operadora, quero que **nenhum repository dependa de cast** para entregar o contrato do port,
para que um campo novo em snake_case não chegue `undefined` silenciosamente em produção.

## Regras de negócio

- **Mapear explicitamente** com método privado `toXxx()` — padrão já usado em `toUser`,
  `toActivationCode` e `toBusiness`.
- **Priorizar por risco:** `follow-up` (usado pelo FIX-005) e `invites` (fluxo de colaborador com
  token) primeiro; `cancellation` depois.
- **Cada mapper nasce com teste** provando que os campos compostos não são `undefined`.
- **Sem regressão de comportamento:** o mapper precisa cobrir todos os campos que o consumidor lê.

## Critérios de aceite

- **CA-1** — `grep -rn 'as unknown as' backend/src --include='*.ts' | grep -v test` shall retornar
  **0** ocorrências fora de comentário.
  prova: `manual:grep`
- **CA-2** — `follow-up.repository.ts` shall usar `toLead()`.
  prova: `unit:follow-up.repository.test.ts`
- **CA-3** — `invites.repository.ts` shall usar `toInvite()`.
  prova: `unit:invites.repository.test.ts`
- **CA-4** — `cancellation.repository.ts` shall usar `toCancellation()` e `toUserSubscription()`.
  prova: `unit:cancellation.repository.test.ts`
- **CA-5** — Suíte completa shall permanecer verde.
  prova: `unit:npx vitest run`

## Não-objetivos

- Não muda contratos de port nem comportamento de negócio.
- Não cobre `Business` nem `ActivationCode` (já feitos nos FIX-001 e FIX-005).
