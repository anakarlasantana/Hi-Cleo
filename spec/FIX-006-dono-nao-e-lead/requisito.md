---
id: FIX-006
titulo: O dono nao pode virar lead dele mesmo
persona: cliente (dono do negocio)
prioridade: ALTA
origem: "05/12/2026: em producao, o unico registro em `leads` era a propria dona (phone 558591870847 = users.phone), criado por message.processor.ts:266 (`leadService.findOrCreate(user.id, phone, user.name || 'Dono')`). Isso polui a lista de clientes e, com o FIX-005 corrigido, faria a Cleo alertar sobre a dona como 'cliente sem resposta'."
estado: corrigido
legacy: true
---

## História

Como dono, quero que a Cleo **não me trate como meu próprio cliente**, para que a lista de clientes
mostre só quem realmente é cliente e os alertas de follow-up façam sentido.

## Regras de negócio

- **Conversa do dono com a Cleo é histórico, não lead.** A resposta ainda é persistida em
  `messages`, mas não cria/atualiza linha em `leads`.
- **A comparação é pelo telefone do dono**, normalizado (só dígitos) — variações de formatação do
  mesmo número não podem furar a regra.
- **Colaborador também é dono.** O mesmo vale para instâncias `user-*` do próprio usuário.
- **Não apagar o passado automaticamente.** Leads já criados com o número do dono precisam de
  decisão explícita (saneamento), não de um `DELETE` silencioso no boot.

## Critérios de aceite

- **CA-1** — Mensagem recebida na instância do dono, vinda do `user.phone`, shall **não** criar nem
  atualizar registro em `leads`.
  prova: `unit:src/modules/queue/message.processor.test.ts`
- **CA-2** — A resposta da Cleo para o dono shall continuar sendo persistida (histórico não se perde).
  prova: `unit:message.processor.test.ts` — `messageRepo.save` chamado
- **CA-3** — Mensagem de um **cliente** (número diferente) shall continuar criando lead normalmente.
  prova: `unit:message.processor.test.ts` (teste existente preservado)
- **CA-4** — A comparação shall ignorar formatação (`+55 85 98708-4847` == `5585987084847`).
  prova: `unit:message.processor.test.ts`
- **CA-5** — A listagem de clientes do dono shall não incluir registro cujo telefone seja o dele.
  prova: `unit:src/modules/leads/leads.repository` (filtro) ou query de listagem

## Não-objetivos

- Não apaga leads existentes com o número do dono (decisão de saneamento separada).
- Não muda o fluxo de onboarding do dono.
- Não altera o `leadService.findOrCreate` para outros chamadores.
