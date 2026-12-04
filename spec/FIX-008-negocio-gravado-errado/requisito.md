---
id: FIX-008
titulo: Onboarding grava o negocio com os campos trocados
persona: cliente (dono do negocio)
prioridade: ALTA
origem: "05/12/2026, dados de producao: businesses.name = 'Engenheira de software', type = '' e services = 'Engenheira de software' (duplicado). O dono declarou a PROFISSAO e o sistema nao separou nome do negocio, tipo e servicos. A Cleo monta o contexto da IA com esses campos, entao atende com informacao errada e nao consegue oferecer o servico certo."
estado: corrigido
legacy: true
---

## História

Como dono, quero que a Cleo **entenda separadamente** o nome do meu negócio, o tipo e os serviços que
offereço, para ela responder aos meus clientes com a informação certa.

## Regras de negócio

- **São três campos distintos.** `name` (nome do negócio), `type` (segmento) e `services` (o que
  oferece). Duplicar o mesmo texto nos três é pior que deixar vazio: a IA recebe ruído como se fosse
  dado.
- **Placeholder não é dado** (mesma regra do FIX-003): `"Seu Negócio"` e `"Serviços que oferece"`
  precisam ser rejeitados.
- **Perguntar em vez de inventar.** Sem resposta utilizável, o onboarding repergunta o campo.
- **O que já está certo não se perde.** Se o dono acertou um campo, os outros não o sobrescrevem.

## Critérios de aceite

- **CA-1** — `negocioUtilizavel()` (irmão de `nomeUtilizavel`) shall rejeitar `"Seu Negócio"`,
  `"Serviços que oferece"`, vazio e telefone.
  prova: `unit:src/modules/onboarding/negocio-utilizavel.test.ts`
- **CA-2** — Com `negocio` respondido e `servicos` não respondido, `services` shall ficar **vazio**
  (nunca copiar o nome do negócio).
  prova: `unit:onboarding.service.test.ts`
- **CA-3** — `type` shall ser preenchido a partir do campo de segmento; sem resposta, vazio.
  prova: `unit:onboarding.service.test.ts`
- **CA-4** — Teste de ponta a ponta do onboarding: `businesses` gravado com os três campos
  distintos e sem placeholder.
  prova: `unit:onboarding.service.test.ts` (asserção no `saveBusinessProfileAndRules`)
- **CA-5** — Registros já corrompidos: decisão de saneamento registrada (script idempotente ou
  descarte explícito).
  prova: `manual` — decisão documentada no desenho

## Não-objetivos

- Não muda as 5 perguntas do onboarding.
- Não altera o prompt da IA que consome esses campos.
- Não corrige os dados existentes automaticamente no boot.
