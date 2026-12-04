---
id: FIX-012
titulo: A propria Cleo e o dono apareciam como clientes
persona: cliente (dono do negocio)
prioridade: MEDIA
origem: "05/12/2026, conta santanaanakala@gmail.com. O banco tinha o lead 558597914065 'Cleo - Secretaria virtual'. Quando a Cleo avisa o dono sobre um cliente novo, o WhatsApp entrega a mensagem em todos os dispositivos -- e a instancia conectada do dono enxerga o numero da Cleo como remetente, criando um 'cliente' que e a propria plataforma. O filtro existing (withoutOwnerLead) so excluia o numero do dono. Com o FIX-011 corrigido, a Cleo apareceria em no_reply como cliente esperando retorno -- e a Cleo responderia a propria notificacao, alimentando loop entre as duas instancias."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que a lista de clientes **contenha apenas clientes**, para nao perder
tempo com registros que sao a propria plataforma ou eu mesmo.

## Regras de negocio

- **Plataforma nao e cliente.** O numero da Cleo (`SECRETARY_PHONE`) e o do dono (`users.phone`)
  nunca entram em listagem de clientes.
- **Nao criar e melhor que filtrar.** O lead da Cleo nao deve nascer: bloquear na origem evita
  lixo no banco e evita a Cleo responder a propria notificacao.
- **Comparacao por telefone normalizado.** `+55 85 9791-4065` e `558597914065` sao o mesmo numero.

## Criterios de aceite

- **CA-1** -- Mensagem cujo remetente e `SECRETARY_PHONE` shall ser ignorada antes de criar lead.
  Prova: `message.processor.test.ts` -- FIX-012 -- 'nao cria lead quando quem manda e o numero da
  Cleo'.
- **CA-2** -- A comparacao shall tolerar formatacao (`+55 85 9791-4065`). Prova: teste 'ignora
  variacoes de formatacao'.
- **CA-3** -- `semContatosDaPlataforma()` (antes `withoutOwnerLead`) shall filtrar dono **e** Cleo.
  Prova: 5 call sites migrados; teste do processor com cliente comum continua criando lead.
- **CA-4** -- Nenhuma listagem (`no_reply`, `list_leads`, `leads_today`, `hot_leads`) shall exibir
  a Cleo. Prova: todas passam pela mesma funcao de filtro.
- **CA-5** -- Mensagem de cliente comum shall continuar sendo processada. Prova: teste 'ainda
  processa cliente comum'.

## Nao-objetivo

- Deduplicar leads por numero entre instancias diferentes.
- Ocultar o dono do historico de auditoria. O lead continua sendo criado para persistir a conversa;
  ele so nao aparece como *cliente*.
