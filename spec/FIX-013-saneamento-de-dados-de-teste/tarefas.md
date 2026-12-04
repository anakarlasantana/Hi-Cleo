# Tarefas — FIX-013

- **T-1** — escopo: `scripts/saneamento-dados-teste.sh` (novo) — fronteira: operação — cobre: CA-1, CA-5 — wave: 1
  (4 blocos de relatório; `--help`; exit 0 sem `--apply`)
- **T-2** — escopo: `scripts/saneamento-dados-teste.sh` — fronteira: operação — cobre: CA-2 — wave: 1
  (transação: `_plataforma` → `messages` → `follow_ups` → `leads`)
- **T-3** — escopo: `scripts/saneamento-dados-teste.sh` — fronteira: operação — cobre: CA-3, CA-4, CA-6 — wave: 1
  (`users.name` → NULL pela regex de placeholder; `businesses` descolado só se os três iguais)
- **T-4** — escopo: `scripts/saneamento-dados-teste.sh` — fronteira: operação — cobre: CA-5 — wave: 1
  (verificação final: `leads_da_plataforma`, `nomes_placeholder`, `negocios_colapsados`)
- **T-5** — escopo: produção — fronteira: operação — cobre: CA-1 a CA-6 — wave: 2 (depende T-1..T-4)
  (dry-run executado 05/12/2026 — 4 grupos listados, nenhuma alteração; `--apply` pendente de decisão do dono)
