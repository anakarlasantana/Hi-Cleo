---
id: FIX-017
titulo: Guarda de loop faltava no caminho do dono
persona: cliente (dono do negocio)
prioridade: CRITICA
origem: "05/12/2026, imediatamente apos o FIX-014 entrar em producao. O cliente real foi silenciado (Jessica Albuquerque, motivo=auto-resposta), mas a conversa dono <-> Cleo continuou em loop: 02:12 e 02:17 com a mesma saudacao e 'Nao entendi bem' repetido. Causa: o FIX-014 colocou a guarda em handleUserWhatsAppMessage (linha 621), mas a conversa do dono acontece em handleSecretaryMessage (linha 183) -- funcoes separadas no mesmo arquivo. Corrigir um caminho nao corrigiu o outro."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que a Cleo **nao entre em loop comigo tampouco**, para eu poder testar e
usar o produto sem queimar IA e spammar meu proprio numero.

## Regras de negocio

- **Toda resposta passa pela guarda.** Existem dois caminhos que respondem (cliente e dono); os dois
  precisam da mesma protecao.
- **Uma fonte de verdade.** A regra vive em `loop-guard.ts` e a avaliacao em uma funcao unica
  (`avaliarGuardaDeLoop`), usada pelos dois caminhos -- nada de copiar a logica.
- **Auto-resposta nao precisa de historico.** Checar primeiro economiza a query quando a mensagem
  ja e claramente um robo.
- **Fail-open continua valendo.**

## Criterios de aceite

- **CA-1** -- `handleSecretaryMessage` shall chamar a guarda antes de qualquer resposta. Prova:
  `message.processor.test.ts` -- FIX-017 -- 'silencia auto-resposta na instancia secretary sem
  chamar IA'.
- **CA-2** -- A guarda shall ser a **mesma** funcao nos dois caminhos. Prova: `avaliarGuardaDeLoop()`
  e o unico ponto de avaliacao; o bloco inline anterior foi removido (CA-2 do FIX-014 preservado).
- **CA-3** -- Repeticao na instancia `secretary` shall silenciar. Prova: teste 'silencia repeticao na
  instancia secretary' (3 mensagens iguais em 5 s).
- **CA-4** -- Mensagem legitima do dono shall continuar sendo respondida. Prova: teste 'continua
  respondendo mensagem legitima do dono' (fail-open).
- **CA-5** -- O silenciamento shall logar `origem: 'secretary'` para distinguir do caminho do
  cliente. Prova: campo `origem` no registro de `warn`.
- **CA-6** -- Zero query duplicada: a resolucao do dono pela guarda shall ser reaproveitada pelo
  fluxo abaixo. Prova: `donoPorTelefone` substitui o `userRepo.findByPhone` posterior.

## Nao-objetivo

- Silenciar o dono permanentemente. A guarda decide por mensagem; o dono continua sendo atendido
  normalmente quando escreve como gente.
- Corrigir a saudacao automatica do WhatsApp do dono. Isso e configuracao dele -- o produto avisa
  na ativacao (FIX-015 CA-4).
