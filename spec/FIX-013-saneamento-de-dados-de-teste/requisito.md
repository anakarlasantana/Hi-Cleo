---
id: FIX-013
titulo: Dados de teste poluindo a leitura da producao
persona: operador/desenvolvedor
prioridade: BAIXA
origem: "05/12/2026, apos o teste ponta a ponta de 04-05/12. Relatorio em producao: 2 leads que sao a plataforma (558597914065 Cleo, 558591870847 dono), 2 usuarios com nome que e rotulo do template (santanaanakala@gmail.com 'Seu Nome' e teste-deploy@hicleo.com.br vazio), 1 negocio colapsado (name=services='Engenheira de software') e 2 leads de fixture ('Cliente Teste', 'Robo'). Sem limpeza, a propria conta usada para validar fica ilegivel e mascara bugs reais."
estado: corrigido
legacy: true
---

## Historia

Como operador, quero **um comando unico que relate e corrija residuos de teste**, para voltar a ler
a producao sem ruido e repetir o teste do zero quando precisar.

## Regras de negocio

- **Relatorio e o padrao.** Nada e alterado sem `--apply` explicito.
- **Idempotente.** Rodar duas vezes seguidas nao muda o resultado da segunda.
- **Ordem respeita FK.** `messages` e `follow_ups` antes de `leads` (senao
  `messages_lead_id_fkey` barra -- foi o erro da primeira tentativa manual).
- **Nao inventar dado.** Sem nome real disponivel, `users.name` vira NULL: a Cleo omite o nome do
  negocio na saudacao (FIX-016) em vez de dizer "assistente de Seu Nome".
- **Nao apagar historico de cliente real.** Leads de fixture sao opcionais (`--remover-leads-de-teste`).

## Criterios de aceite

- **CA-1** -- Sem argumentos, o script shall apenas relatar. Prova: dry-run em producao 05/12/2026
  listou os 4 grupos e terminou com "Nada foi alterado".
- **CA-2** -- `--apply` shall remover leads da plataforma respeitando a FK. Prova: `messages` e
  `follow_ups` apagados antes de `leads`, em transacao.
- **CA-3** -- `users.name` que for rotulo do template shall virar NULL. Prova: regex cobre
  `Seu Nome`, `[seu nome]`, `(seu nome)`, `<seu nome>`.
- **CA-4** -- `businesses` com `name`/`type`/`services` identicos shall ser descolado. Prova: update
  condicionado aos tres iguais (nao toca o caso `type` NULL).
- **CA-5** -- O script shall terminar com uma verificacao pos-aplicacao. Prova: contagem de
  `leads_da_plataforma`, `nomes_placeholder`, `negocios_colapsados`.
- **CA-6** -- Rodar duas vezes shall ser seguro. Prova: todos os updates sao condicionais; deletes
  filtram por predicado que deixa de casar.

## Nao-objetivo

- Corrigir o nome real do negocio da cliente. E dado dela; o script so remove o que e invalido.
- Resetar o banco. Saneamento e cirurgico, nao destrutivo em massa.
