---
id: FIX-009
titulo: Sessao dessincronizada derruba o atendimento em silencio
persona: cliente (dono do negocio)
prioridade: CRITICA
origem: "05/12/2026, monitorando a conta santanaanakala@gmail.com. A Evolution respondia `open` para a instancia user-6c882991..., mas o banco tinha status=disconnected (connected_at 13:09:24, disconnected_at 13:10:00 -- 36 segundos depois) e last_check 13:09:24. Como whatsapp_sessions.findByInstance filtra status='active' e message.processor faz `if (!session) return`, TODA mensagem de cliente era descartada. O connection-monitor so sabia marcar queda (markDisconnected) e nunca reativava: a sessao ficou orfa. Causa do disparo: os ~10 reinicios de backend da sessao de correcoes -- um close transitorio foi capturado e o open seguinte se perdeu. Qualquer deploy ou restart da VPS derrubava o atendimento de todos os clientes daquele dono, sem nenhum sinal."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que a Cleo **continue atendendo depois de um restart do servidor**, para
nao descobrir que parei de responder so quando o cliente reclamar.

## Regras de negocio

- **A Evolution e a fonte da verdade.** O estado real do WhatsApp vem de `getStatus`, nao do banco.
- **Reconciliacao nos dois sentidos.** Se a Evolution diz `open` e o banco diz `disconnected`,
  reativar. Se diz `close` e o banco diz `active`, marcar queda. Antes so existia o segundo caso.
- **Nunca silencioso.** Cada ciclo loga o que fez.
- **Idempotente.** Reativar uma sessao ja ativa nao pode duplicar linha (indice unico parcial).

## Criterios de aceite

- **CA-1** -- O monitor shall reativar a sessao quando a Evolution responder `open` e o banco estiver
  `disconnected`. Prova: `reconciliacao.test.ts` -- caso "open + disconnected".
- **CA-2** -- O monitor shall marcar queda quando a Evolution responder `close` e o banco estiver
  `active`. Prova: teste "close + active" (comportamento anterior preservado).
- **CA-3** -- A reconciliacao shall iterar **todas** as sessoes, nao apenas as ativas -- a orfa e
  justamente a que precisa ser vista. Prova: `listAllSessions()` no port + teste.
- **CA-4** -- Cada ciclo shall logar `{verificadas, reativadas}` em `info`. Prova: log de producao
  `{"module":"monitor","instance":"secretary","verificadas":1,"reativadas":0}`.
- **CA-5** -- `activateSession` shall ser idempotente. Prova: duas chamadas seguidas sem erro.
- **CA-6** -- Um restart do backend shall nao deixar sessao orfa apos o proximo ciclo. Prova:
  producao 05/12/2026 -- sessao `active`, monitor estavel, 0 descartes.

## Nao-objetivo

- Reconectar o WhatsApp automaticamente (exige QR novo; e acao do dono). O monitor **detecta e
alinha o estado**, nao faz pareamento.
