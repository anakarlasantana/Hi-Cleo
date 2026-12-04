---
id: FIX-010
titulo: Mensagem de cliente descartada sem nenhum rastro no log
persona: operador/desenvolvedor
prioridade: ALTA
origem: "05/12/2026, durante o FIX-009. `handleUserWhatsAppMessage` fazia `if (!session) return` -- sem log, sem metrica, sem alerta. Com a sessao dessincronizada (FIX-009), a Cleo ficou muda por ~2h e o unico sintoma foi o usuario dizer 'a Cleo nao responde'. Nao havia como saber, olhando o log, que mensagens estavam sendo descartadas nem de qual instancia vinham."
estado: corrigido
legacy: true
---

## Historia

Como operador do sistema, quero **ver no log que uma mensagem foi descartada e por que**, para
diagnosticar 'a Cleo nao responde' em minutos em vez de horas.

## Regras de negocio

- **Descarte e evento, nao ausencia.** Se o sistema decide nao processar, isso precisa aparecer.
- **O log precisa identificar a instancia.** Sem `instance` no registro, nao da para saber qual dono
  ficou sem atendimento.
- **A mensagem nao deve ser logada em conteudo** (LGPD): so o fato, a instancia e o motivo.

## Criterios de aceite

- **CA-1** -- Quando nao houver sessao ativa para a instancia, o processor shall logar `warn` com
  `{module, instance}` e um texto acionavel apontando `/health` e o monitor. Prova:
  producao 05/12/2026 -- o log apareceu durante a janela dessincronizada.
- **CA-2** -- O texto do log shall ser acionavel (dizer o que verificar), nao apenas "no session".
  Prova: mensagem cita `whatsapp_sessions`, `/health` e o monitor de conexao.
- **CA-3** -- O conteudo da mensagem shall nao ser logado. Prova: revisao do registro -- so
  `instance` e `motivo`.
- **CA-4** -- O descarte shall continuar retornando sem excecao (nao derruba o job). Prova: teste
  do processor `ignores messages for unknown instances`.

## Nao-objetivo

- Alerta ativo ao admin por WhatsApp. Ficou no backlog: exige limiar de repeticao para nao spammar
  e o canal (`MONITOR_ADMIN_PHONE`) ainda nao tem numero definido.
