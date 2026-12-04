# Desenho — FIX-007

## O problema

```bash
grep -rn 'as unknown as' backend/src --include=*.ts | grep -v test

cancellation/cancellation.repository.ts:15   data as unknown as Cancellation
cancellation/cancellation.repository.ts:33   data as unknown as Cancellation
cancellation/cancellation.repository.ts:64   data as unknown as UserSubscription
cancellation/cancellation.repository.ts:93   record as unknown as Cancellation
cancellation/cancellation.repository.ts:111  record as unknown as Cancellation
invites/invites.repository.ts:20             invite as unknown as Invite
invites/invites.repository.ts:30             data as unknown as Invite
invites/invites.repository.ts:54             data as unknown as Invite[]
onboarding/onboarding.repository.ts:15       data as unknown as OnboardingState
rules/rules.repository.ts:14                 data as unknown as Rule[]
rules/rules.repository.ts:24                 data as unknown as Rule
webhooks/webhooks.controller.ts:154          data as unknown as MensagemEvolution
```

## Por que isso é bug, não estilo

```
Drizzle devolve  camelCase   (userId, createdAt, lastInteraction)
Os ports usam   snake_case   (user_id, created_at, last_interaction)
```

O cast convence o TypeScript de que está tudo bem. Em runtime o campo é `undefined`. **Nenhum erro,
nenhum log** — o sintoma aparece longe da causa.

Histórico real desse padrão nesta base: FIX-001 (`user_id` undefined → QR nunca gerado), FIX-005
(campos `undefined` no follow-up), FIX-008 (`Business` colapsado), FIX-007 parcial (`Message`).

## Decisão: mapper explícito por repository

```ts
private toCancellation(row: typeof cancellations.$inferSelect): Cancellation {
  return { id: row.id, user_id: row.userId, ... };
}
```

O compilador passa a **cobrar** o mapeamento: campo novo na tabela não entra no tipo até ser mapeado.

## Estado atual (parcial — assumido)

| Arquivo | Casts | Estado |
| :--- | :-- | :--- |
| `messages.repository.ts` | 4 → 0 | ✅ `toMessage()` |
| `cancellation` | 5 | ⏳ pendente |
| `invites` | 3 | ⏳ pendente |
| `onboarding` | 1 | ⏳ pendente |
| `rules` | 2 | ⏳ pendente |
| `webhooks.controller` | 1 | ⏳ pendente (normalização de payload v2, tratada no BUG-004) |

## Por que não foi feito de uma vez

Cada mapper exige exercitar o fluxo correspondente. `invites` é token de colaborador — um mapper errado
troca um bug silencioso por outro. **Um arquivo bem feito + backlog honesto** é melhor que três pela
metade.

## Ordem recomendada

`cancellation` → `rules` → `onboarding` → `invites` (último, por ser o mais sensível).
