# Desenho — FIX-005

## O problema, medido em produção (05/12/2026)

```
follow_ups = 0        depois de 20 mensagens e 4 inbound
leads      = 1        e esse 1 era a própria dona, com last_interaction NULL
```

## Duas causas no mesmo arquivo

```ts
// follow-up.repository.ts — antes
.where(and(
  eq(leads.userId, userId),
  lt(leads.lastInteraction, threshold),   // ← (1)
  ...
))
... as unknown as Lead[]                   // ← (2)
```

| # | Causa | Efeito |
| :-- | :--- | :--- |
| 1 | `NULL < timestamp` = NULL, não TRUE | todo lead sem interação é invisível — o caso mais crítico |
| 2 | `as unknown as Lead[]` | camelCase num port snake_case → campos `undefined` |

A causa (2) é a mesma classe do FIX-001: o TypeScript não reclama porque o cast silencia.

## Decisão

```ts
or(
  lt(leads.lastInteraction, threshold),
  and(isNull(leads.lastInteraction), lt(leads.createdAt, threshold)),
)
```

Mais `toLead()` explícito no lugar do cast.

## Por que NULL é o caso mais crítico, não a exceção

Um lead nasce no primeiro contato. Se a criação não grava `last_interaction` — e ela não grava —
**todo lead novo é NULL** até o cliente falar de novo. A query estava excluindo a população inteira
que o follow-up existe para atender.

## Alternativas descartadas

- **`coalesce(last_interaction, created_at)`.** Esconde a intenção e impede usar índice por coluna.
- **Só corrigir o cast.** Os campos chegariam certos, mas a lista continuaria vazia.
- **Só corrigir o NULL.** Metade dos campos do lead chegariam `undefined` e a mensagem de follow-up
  sairia sem nome.

## Prova

`follow-up.repository.test.ts` inspeciona o SQL montado (não há Postgres no runner): captura o
`where` e verifica `IS NULL` combinado com `OR`. Produção: `varri N, M qualificado(s), K alerta(s)`.
