---
id: FIX-011
titulo: Lead com last_interaction NULL era invisivel para "sem resposta"
persona: cliente (dono do negocio)
prioridade: ALTA
origem: "05/12/2026, conta santanaanakala@gmail.com. A dona perguntou 'tenho mensagens sem resposta?' e a Cleo respondeu que estava tudo em dia mesmo havendo conversa pendente. Medido no banco: o lead 558591870847 tinha last_interaction NULL. leads.repository.listNoReply usava so `lt(leads.lastInteraction, threshold)` -- em SQL, NULL < timestamp avalia como NULL, nao TRUE, entao o WHERE descarta a linha e o lead fica invisivel para sempre. Mesma classe do BUG-012 (FIX-005), que corrigiu o follow-up e nao esta query."
estado: corrigido
legacy: true
---

## Historia

Como dono do negocio, quero que a Cleo **liste as conversas que esfriaram**, para retomar contato
antes de perder o cliente -- hoje ela diz 'tudo em dia' mesmo com pendencia.

## Regras de negocio

- **"Sem resposta" = o assunto acabou.** Definido pelo dono: ninguem respondeu ou o cliente nao
  fala ha muito tempo. Operacionalizado como: `last_interaction` mais antigo que o limiar.
- **`last_interaction` so e atualizado em inbound.** Isso e o que permite usar o campo como relogio
  da conversa sem olhar a direcao da ultima mensagem.
- **NULL significa "nunca houve interacao registrada" e precisa entrar.** Para esses, o relogio e
  `created_at`.
- **Limiar padrao de 48h.** Mantido: e o que o dono descreveu como "assunto acabou".

## Criterios de aceite

- **CA-1** -- A query shall incluir lead com `last_interaction IS NULL`. Prova:
  `leads.repository.test.ts` -- WHERE contem `is null` combinado com `or`.
- **CA-2** -- Para NULL, o relogio shall ser `created_at`. Prova: teste -- WHERE cita
  `last_interaction`, `created_at` e tem 2+ comparacoes `<`.
- **CA-3** -- Conversas encerradas (`closed`/`lost`) shall continuar fora. Prova: teste.
- **CA-4** -- O limiar recebido shall ser respeitado. Prova: teste com `hoursThreshold=1` confere
  o epoch no SQL.
- **CA-5** -- Cliente que falou ha 1h shall **nao** aparecer (interacao recente). Prova: logica
  `last_interaction >= threshold` exclui.

## Nao-objetivo

- Detectar "ultima mensagem e outbound" no SQL. `last_interaction` so muda em inbound, entao a
  janela ja expressa a intencao; cruzar direcao seria complexidade sem ganho.
- Comando separado de "conversas frias". O dono quer um conceito so.
