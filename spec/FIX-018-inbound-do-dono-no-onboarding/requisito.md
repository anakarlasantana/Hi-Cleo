---
id: FIX-018
titulo: Mensagem inbound do dono nao e persistida durante o onboarding
persona: cliente (dono do negocio)
prioridade: MEDIA
origem: "05/12/2026, levantamento do FIX-017 e da FEAT-001. Em message.processor.ts, handleSecretaryMessage so salva o inbound do dono na linha 383, depois do bloco de onboarding. Como o onboarding faz `return` na linha ~309, TODA mensagem do dono durante o onboarding fica fora de `messages`: so a resposta da Cleo (via respond) e salva. Consequencias: historico unilateral (o dono nao ve o que escreveu), recentOwnerHistory sem as falas dele e a guarda de repeticao do FIX-017 sem historico nessa fase."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que **tudo que eu escrevo fique registrado**, para poder reler a conversa
e para a Cleo nao repetir perguntas que eu ja respondi.

## Regras de negocio

- **Mensagem recebida e registro, nao resposta.** Persistir o inbound nao depende de haver resposta.
- **Persistir antes de qualquer `return`.** O onboarding tem tres saidas antecipadas; todas precisam
do inbound salvo.
- **Uma vez so.** O caminho completo ja salva na linha 383; a correcao nao pode duplicar.
- **Vale em qualquer fase.** Onboarding, termos, comandos e conversa livre.

## Criterios de aceite

- **CA-1** -- A mensagem inbound do dono shall ser persistida antes de qualquer `return` do onboarding.
  Prova: teste -- mensagem durante onboarding grava em `messages` com `direction='inbound'`.
- **CA-2** -- A persistencia shall ser unica no caminho completo. Prova: teste conta 1 gravacao de
  inbound por mensagem quando o onboarding ja terminou.
- **CA-3** -- O historico do dono shall ser bilateral em qualquer fase. Prova: apos 2 mensagens do
  dono no onboarding, `getByLead` devolve inbound + outbound.
- **CA-4** -- A guarda de repeticao do FIX-017 shall ter historico inbound no onboarding. Prova: teste
  com 3 mensagens identicas durante onboarding -> silencia por `repeticao`.
- **CA-5** -- O comportamento atual nao shall regredir. Prova: suite existente de onboarding verde.

## Nao-objetivo

- Reescrever o onboarding para gravar mensagem por mensagem dentro do servico. O ponto de gravacao no
  processor ja e o lugar certo (persist-then-dispatch).
- Migrar o historico antigo. O que foi perdido nao e recuperavel.
