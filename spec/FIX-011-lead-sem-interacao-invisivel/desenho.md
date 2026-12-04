# Desenho — FIX-011

## O problema, medido em produção (05/12/2026)

```
phone          | name      | last_interaction
558591870847   | Seu Nome  | NULL              ← invisível
```

```ts
// leads.repository.ts — antes
lt(leads.lastInteraction, threshold)
```

Em SQL, `NULL < timestamp` avalia como **NULL, não TRUE** — o `WHERE` descarta a linha.

## A semântica (definida pelo dono)

> "Sem resposta é que ninguém me respondeu ou nenhum cliente falou comigo há muito tempo. Ou seja, o
> assunto acabou, não tem interação há um tempo."

Isso **valida a janela de 48h** que já existia. O que estava errado não era o conceito — era:

1. `NULL` invisível;
2. leads não existiam, porque a sessão estava dessincronizada (FIX-009).

## Por que `last_interaction` serve como relógio

```ts
updateLastInteraction(lead.id)   // chamado SÓ quando o cliente fala (inbound)
```

Como só muda em inbound, o campo **é** "última vez que o cliente falou". Não é preciso olhar a direção
da última mensagem nem fazer subquery em `messages`.

## Decisão

```ts
or(
  lt(leads.lastInteraction, threshold),
  and(isNull(leads.lastInteraction), lt(leads.createdAt, threshold)),
)
```

Para o caso NULL o relógio é `created_at`: lead criado há 3 dias sem nenhuma interação está tão frio
quanto um que falou há 3 dias.

## Alternativas descartadas

- **`coalesce(last_interaction, created_at) < threshold`.** Mesmo efeito, mas esconde a intenção e
  impede usar índice por coluna. O `OR` explícito é testável na forma do SQL.
- **Adicionar coluna `last_message_direction`.** Resolveria a definição "aguardando resposta da Cleo",
  que **não** é o que o dono pediu — ele quer conversa esfriada. Complexidade sem demanda.
- **Janela curta (60 min).** Abarrotaria a lista com conversa que acabou de começar.

## Cobertura

`leads.repository.test.ts` (novo) inspeciona o SQL montado — mesma técnica do FIX-005, porque não há
Postgres no runner de teste.
