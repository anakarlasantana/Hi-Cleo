# Desenho — FIX-008

## O problema, medido em produção (05/12/2026)

```sql
select name, type, services from businesses;
-- name:     'Engenheira de software'
-- type:     ''
-- services: 'Engenheira de software'      ← duplicado
```

A dona respondeu à pergunta "qual é o seu negócio?" com a **profissão**. O sistema gravou o mesmo
texto em dois campos e deixou o terceiro vazio.

## Por que importa

A Cleo monta o contexto da IA com esses campos. Com `name` e `services` iguais e `type` vazio, ela
atende com informação errada e não consegue oferecer o serviço certo ao cliente final.

## Decisão

`saveBusinessProfileAndRules` passou a gravar os três campos separadamente, sem reaproveitar o mesmo
`data.negocio`:

| Campo | Fonte |
| :--- | :--- |
| `name` | nome do negócio |
| `type` | ramo/segmento |
| `services` | serviços oferecidos |

Mais `negocioUtilizavel()` — irmão de `nomeUtilizavel`, rejeitando placeholder em cada campo.

## Por que o FIX-015 complementa

O FIX-008 corrige a **gravação**; o FIX-015 corrige a **entrada** (template com colchetes, para o
comprador não mandar rótulo). Um sem o outro deixa o buraco em uma das pontas.

## Dado já gravado

O valor existente continua errado. O FIX-013 remove o que é inválido, mas **não inventa** nome de
negócio — só o dono sabe qual é.
