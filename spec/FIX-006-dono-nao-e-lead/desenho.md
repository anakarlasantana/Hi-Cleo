# Desenho — FIX-006

## O problema, medido em produção (05/12/2026)

```sql
select phone, name, last_interaction from leads;
-- 558591870847 | Seu Nome | NULL     ← é a própria dona (users.phone)
```

`handleSecretaryMessage` cria um lead de auditoria com o telefone do dono para persistir as respostas
da Cleo (padrão persist-then-dispatch). Correto para auditoria, errado para "lista de clientes".

## A consequência em cadeia

```
FIX-005 corrigido  →  lead NULL entra na varredura
                   →  a dona é "cliente sem resposta"
                   →  a Cleo alerta a dona sobre ela mesma
```

Um fix sem o outro produz um bug novo. Por isso os dois entraram na mesma rodada.

## Decisão

Filtrar **na leitura**, sem impedir a criação (o histórico de auditoria é legítimo):

```ts
function semContatosDaPlataforma(leads, user) {
  const ignorar = new Set([normalizePhone(user.phone), normalizePhone(env.SECRETARY_PHONE)]);
  return leads.filter((l) => !ignorar.has(normalizePhone(l.phone)));
}
```

Aplicada em 5 pontos: `list_leads`, `leads_today`, `no_reply`, `hot_leads` e a listagem de recentes.

> O nome começou como `withoutOwnerLead` (só o dono) e virou `semContatosDaPlataforma` no **FIX-012**,
> quando a própria Cleo apareceu como lead.

## Alternativas descartadas

- **Não criar o lead do dono.** Perde o padrão persist-then-dispatch: se o envio do WhatsApp falhar,
  a resposta da Cleo se perde sem histórico.
- **Marcar o lead do dono com status próprio.** Exigiria migração e todo filtro precisaria conhecer o
  novo status.
- **Filtrar por nome ("Dono").** O nome é editável; o telefone é a identidade.
