---
id: FIX-014
titulo: Cleo entra em loop com saudacao automatica do WhatsApp
persona: cliente (dono do negocio)
prioridade: CRITICA
origem: "05/12/2026, conta santanaanakala@gmail.com. Medido no banco e no log: 14:07:39 inbound 'Ola! Sou a assistente de Seu Nome...', 14:07:40 outbound 'Nao entendi bem', 14:07:43 inbound (mesma saudacao), 14:07:44 outbound, 14:07:47 inbound. Dois robos conversando entre si. Cada volta e uma chamada de IA (~8,7 s de processamento), inunda o numero e aumenta risco de ban. Qualquer dono com mensagem de saudacao ou ausencia do WhatsApp Business ativa entra nisso -- nao e caso isolado."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que a Cleo **pare de conversar com outros robos**, para nao queimar
creditos de IA nem arriscar o banimento do meu numero.

## Regras de negocio

- **Robo nao e cliente.** Mensagem que se identifica como automatica nao merece resposta.
- **Repeticao mecanica e sinal suficiente.** 3+ textos iguais em 10 minutos nao e conversa.
- **Silenciar e barato: a chamada de IA e o custo real do loop.** Decidir antes de gerar resposta.
- **Fail-open.** Falha na guarda nunca pode impedir de atender um cliente real.
- **Silencio com rastro.** Todo silenciamento loga `warn` com o motivo.

## Criterios de aceite

- **CA-1** -- `pareceAutoResposta()` shall reconhecer o texto real do loop e variantes. Prova:
  `loop-guard.test.ts` -- 9 padroes, incluindo a frase exata de producao.
- **CA-2** -- `repeticaoSuspeita()` shall disparar com 3+ textos iguais normalizados na janela.
  Prova: testes com 3 iguais, 2 iguais e fora da janela.
- **CA-3** -- A guarda shall rodar **antes** de gerar qualquer resposta (local ou IA). Prova:
  producao 05/12/2026 -- mensagem silenciada processada em **48 ms** em vez de 8.734 ms.
- **CA-4** -- O silenciamento shall logar `warn` com `motivo`. Prova: log de producao
  `{motivo:"auto-resposta"}` e `{motivo:"repeticao"}`.
- **CA-5** -- Mensagem legitima shall continuar sendo respondida. Prova: teste 'ainda processa
  cliente comum' (FIX-012) e os testes de `deveSilenciarContato` com texto humano.
- **CA-6** -- Falha na guarda shall ser fail-open. Prova: `try/catch` que loga e segue.

## Nao-objetivo

- Banir o contato permanentemente. O silencio e por mensagem: quando a conversa volta a ser humana,
  a Cleo responde normalmente.
- Detectar robos por metadado do WhatsApp (`fromMe`, `isBaileys`). O sinal textual e suficiente e
  testavel sem rede -- e o metadado nao distingue saudacao automatica de pessoa.
