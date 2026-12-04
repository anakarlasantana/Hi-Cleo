# Desenho — FIX-013

## O relatório, medido em produção (05/12/2026)

```
--- 1. leads que são a plataforma ou o próprio dono ---
 558597914065 | Cleo - Secretária virtual | new | cleo
 558591870847 | Seu Nome                  | new | dono

--- 2. usuários com nome que é rótulo do template ---
 santanaanakala@gmail.com   | Seu Nome
 teste-deploy@hicleo.com.br | (vazio)

--- 3. negócios com campos colapsados ---
 Engenheira de software | type: null | services: Engenheira de software

--- 4. leads de teste ---
 Cliente Teste (5511977776666)
 Robo          (5511955554444)
```

## Por que a primeira tentativa manual falhou

```
ERROR: update or delete on "leads" violates foreign key
       "messages_lead_id_fkey"
```

Os 30 registros da conversa da dona com a Cleo apontam para o lead. A ordem importa:
`messages` e `follow_ups` → depois `leads`.

## Decisão

Script único, **relatório por padrão**:

| Modo | O que faz |
| :--- | :--- |
| (nenhum) | 4 consultas de diagnóstico e sai |
| `--apply` | remove leads da plataforma, limpa `users.name`, descola `businesses` |
| `--apply --remover-leads-de-teste` | também remove os leads de fixture |

Cada correção é **condicional** (idempotência):

- `delete ... where l.phone = u.phone or l.phone = '<cleo>'` — depois da primeira execução não casa mais
- `update users set name = null where name ~* '<placeholder>'` — idem
- `update businesses set type = null where name = type and name = services` — com `type` NULL, a
  comparação é NULL (não TRUE), então o registro não é tocado

## Alternativas descartadas

- **`TRUNCATE` / reset.** Destruiria dados reais junto.
- **Corrigir o nome do negócio automaticamente.** "Engenheira de software" é a profissão que a dona
  digitou; inventar um nome de negócio seria pior que deixar como está.
- **Deletar também o lead do dono.** É o histórico de auditoria da conversa com a Cleo. Fica sob
  `--apply` porque o dono é a própria conta, mas o histórico é dele.

## Observação

O script **não** substitui o FIX-012: ele limpa o passado, o guard impede o futuro.
