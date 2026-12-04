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

## Estado: concluído (05/12/2026)

| Arquivo | Casts | Como ficou |
| :--- | :-- | :--- |
| `messages.repository.ts` | 4 → 0 | `toMessage()` |
| `cancellation` | 5 → 0 | `toCancellation()` + mapper de `UserSubscription` |
| `invites` | 3 → 0 | `toInvite()` + `toInviteStatus()` validado |
| `onboarding` | 1 → 0 | `toOnboardingState()` + `toStep()` + `normalizarData()` |
| `rules` | 2 → 0 | `toRule()` |
| `webhooks.controller` | 2 → 0 | `isMensagemEvolution()` (guarda de forma) + `estadoDaConexao()` |

`grep -rn 'as unknown as' backend/src` fora de comentários e testes: **0**.

### O que mudou de comportamento (de propósito)

Três campos vêm do banco como `text` livre e antes circulavam como se fossem
união de tipos, só porque o cast silenciava:

| Campo | Antes (cast) | Agora (validado) |
| :--- | :--- | :--- |
| `onboarding_states.step` | `as OnboardingStep` | `toStep()` — valor desconhecido cai em `awaiting_intro_confirmation` |
| `invites.status` | `as InviteStatus` | `toInviteStatus()` — valor desconhecido cai em `pending` |
| `onboarding_states.data` (jsonb) | JSON cru entregue à IA | `normalizarData()` — só `Record<string, string>` |

As listas canônicas viraram `ONBOARDING_STEPS` e `INVITE_STATUSES` (`as const`)
em `shared/types`, e os tipos são derivados delas — assim o validador não pode
ficar dessincronizado do tipo.

### Impacto nos dados de produção (verificado)

```
onboarding_states: 1 linha, step = 'completed'   → válido
invites:           0 linhas                     → sem risco
```

## Ordem seguida

`messages` → `rules` → `onboarding` → `cancellation` → `invites` → `webhooks`.

`invites` ficou por último por ser fluxo de token de colaborador: o mapper errado
trocaria um bug silencioso por outro. `webhooks` fechou com guarda de forma, não
com cast — payload malformado é descartado na borda.

## Prova

`persistence.mapping.test.ts` — **22 testes**: uma linha em **camelCase** por
repository, conferindo o objeto **snake_case** campo por campo, mais 9 casos de
payload malformado na guarda do webhook.
