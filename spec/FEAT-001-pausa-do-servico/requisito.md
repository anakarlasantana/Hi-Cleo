---
id: FEAT-001
titulo: Pausa do servico mantendo o site como vitrine
persona: operadora
prioridade: ALTA
origem: "05/12/2026. Necessidade operacional: silenciar a Cleo no WhatsApp (conter loop, conter consumo de IA, fazer manutencao) sem derrubar o site. A decisao de escopo foi C3: pausar TAMBEM o checkout -- o site fica no ar como vitrine, sem vender enquanto o atendimento estiver parado. Motivacao do C3: nao vender algo que nao pode ser entregue, ja que a ativacao depende do WhatsApp."
estado: corrigido
legacy: true
---

## Historia

Como operadora do sistema, quero **pausar o atendimento com um comando**, para conter um incidente ou
fazer manutencao sem derrubar o site e sem perder as mensagens que chegarem na janela.

## Regras de negocio

- **Uma flag, um estado.** `SERVICO_PAUSADO` controla tudo. Duas flags independentes criariam estados
  incoerentes (WhatsApp ligado + checkout desligado, ou o inverso).
- **Nada se perde.** Mensagem recebida e lead sao persistidos **antes** do silencio; ao religar, o dono
  as ve em "sem resposta" -- que e a proposta central do produto.
- **Pagamento ja iniciado nao se perde.** O webhook do Mercado Pago continua ativo: um PIX gerado antes
  da pausa pode ser pago, e o dinheiro nao pode ser recusado.
- **A sessao do WhatsApp nao e desconectada.** Religar nao pode exigir QR novo.
- **Silencio explicito.** Cada mensagem silenciada loga `warn` -- pausa nao pode parecer bug.
- **O `affiliate-automation` nao e afetado** (roda por systemd, fora do compose).

## Criterios de aceite

- **CA-1** -- `SERVICO_PAUSADO` shall ser uma flag de ambiente booleana, default `false`. Prova:
  schema zod em `shared/config/env.ts` + validacao no boot.
- **CA-2** -- Com a flag ligada, nenhuma resposta shall ser enviada pela Cleo no caminho do **cliente**.
  Prova: teste -- `sendText` nao chamado, `generateClientReply` nao chamado.
- **CA-3** -- Com a flag ligada, nenhuma resposta shall ser enviada no caminho do **dono**. Prova:
  teste -- `sendText` nao chamado.
- **CA-4** -- A mensagem inbound shall ser persistida antes do silencio, nos dois caminhos. Prova:
  `pausa.test.ts` -- cliente: lead criado, `save(...,'inbound')` e `updateLastInteraction`; dono:
  `save(...,'inbound')` com zero `sendText`. **Depende do FIX-018** para valer tambem no onboarding
  (implementado na mesma rodada).
  **Excecao declarada:** mensagem de ativacao (`ATIVAR-XXXX`) de quem ainda nao tem cadastro --
  nao existe lead para vincular, entao nao ha onde persistir. Ver 'Limitacao conhecida'.
- **CA-5** -- `POST /api/payments` shall responder **503** com `{ code: 'servico_pausado' }`. Prova:
  teste de controller.
- **CA-6** -- O webhook do Mercado Pago shall processar normalmente com a flag ligada. Prova: teste --
  `handleApprovedPayment` chamado, resposta 200.
- **CA-7** -- `/checkout` shall renderizar em modo vitrine: planos visiveis, formulario oculto, aviso
  claro de indisponibilidade. Prova: inspecao da pagina em producao com a flag ligada.
- **CA-8** -- Landing, `/termos`, `/health` e o monitor de conexao shall continuar respondendo. Prova:
  `curl` 200 em cada com a flag ligada.
- **CA-9** -- A sessao do WhatsApp shall permanecer `active` durante a pausa. Prova: `whatsapp_sessions`
  inalterada e `verificadas/reativadas` do monitor estavel.
- **CA-10** -- Cada silenciamento shall logar `warn` com `{ module, origem, pausado: true }`. Prova: log
  em producao.
- **CA-11** -- Com a flag desligada, o comportamento shall ser identico ao atual. Prova: suite completa
  verde com `SERVICO_PAUSADO=false`.

## Limitacao conhecida

- **Mensagem de ativacao durante a pausa nao e registrada.** O bloco de ativacao roda antes de
  existir usuario/lead, e a pausa o intercepta. Como o checkout tambem esta pausado (C3), nao ha
  novos compradores na janela; quem pagou antes precisa ser conferido na retomada (ver o runbook
  `docs/tecnico/operacao-pausa-atendimento.md`). Alternativa descartada: deixar a ativacao fora da
  pausa -- contradiz 'nenhuma resposta' e manteria a Cleo ativa justamente durante o incidente.

## Nao-objetivo

- Desconectar a Evolution (`logout`) ou parar containers. A pausa e logica: reversivel em segundos e sem
  perder mensagem.
- Agendar a pausa (janela de horario). E uma acao manual, nao um cron.
- Notificar os clientes finais sobre a pausa. Se for necessario, e comunicacao ativa -- decisao do dono.
