#!/usr/bin/env bash
#
# Saneamento de dados de teste — FIX-013.
#
# POR QUE existe: o teste ponta a ponta de 04-05/12/2026 deixou resíduos que
# confundem a leitura da produção:
#
#   * leads que são a própria plataforma (número do dono e número da Cleo) —
#     apareciam em `no_reply` como "cliente esperando retorno";
#   * `users.name` gravado como o rótulo do template ("Seu Nome"), porque o
#     comprador copiou "ATIVAR-XXXX | Seu Nome | ..." sem substituir (FIX-003/015);
#   * `businesses` com `name`, `type` e `services` todos iguais ao texto do
#     onboarding (BUG-015);
#   * leads de teste ("Cliente Teste", "Robo") que nunca existiram.
#
# SEGURANÇA: roda em modo RELATÓRIO por padrão. Nada é alterado sem `--apply`.
#
# Uso:
#   ./scripts/saneamento-dados-teste.sh                  # só relatório
#   ./scripts/saneamento-dados-teste.sh --apply          # aplica
#   ./scripts/saneamento-dados-teste.sh --apply --remover-leads-de-teste
#
# Pré-requisito: rodar no host de produção (/opt/hi-cleo) com o container do
# banco de pé. Todos os comandos são idempotentes.

set -euo pipefail

CONTAINER="${CONTAINER:-hicleo-app-db}"
DB_USER="${DB_USER:-hicleo}"
DB_NAME="${DB_NAME:-hicleo}"
APPLY="false"
REMOVER_TESTE="false"

for arg in "$@"; do
  case "$arg" in
    --apply) APPLY="true" ;;
    --remover-leads-de-teste) REMOVER_TESTE="true" ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) echo "argumento desconhecido: $arg" >&2; exit 2 ;;
  esac
done

psql_ro() {
  docker exec -i "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -P pager=off "$@"
}

# Números que são a plataforma, não clientes.
SECRETARY_PHONE="${SECRETARY_PHONE:-558597914065}"

echo "=============================================================="
echo " Saneamento de dados de teste (FIX-013)"
echo " modo: $([ "$APPLY" = "true" ] && echo 'APLICAR' || echo 'RELATORIO (nada sera alterado)')"
echo " container: $CONTAINER   banco: $DB_NAME"
echo " numero da Cleo: $SECRETARY_PHONE"
echo "=============================================================="
echo

echo "--- 1. leads que são a plataforma ou o próprio dono ----------------"
psql_ro -c "
  select l.phone, l.name, l.status,
         case when u.phone = l.phone then 'dono' else 'cleo' end as motivo
  from leads l
  join users u on u.id = l.user_id
  where l.phone = u.phone or l.phone = '${SECRETARY_PHONE}'
  order by motivo, l.phone;
"
echo

echo "--- 2. usuários com nome que é rótulo do template ------------------"
psql_ro -c "
  select id, email, name
  from users
  where name is null
     or trim(name) = ''
     or name ~* '^[\[(<]?\s*(seu|sua)?\s*(nome|neg[oó]cio|servi[cç]os)[^a-z]*$'
  order by created_at;
"
echo

echo "--- 3. negócios com campos colapsados (BUG-015) --------------------"
psql_ro -c "
  select b.user_id, b.name, b.type, b.services
  from businesses b
  where b.name is not null
    and (b.name = b.type or b.name = b.services or b.type = b.services)
  order by b.created_at;
"
echo

echo "--- 4. leads de teste (nome de robô/fixture) -----------------------"
psql_ro -c "
  select id, phone, name, status, created_at
  from leads
  where name ~* '^(cliente teste|robo|robô|teste)$'
  order by created_at;
"
echo

if [ "$APPLY" != "true" ]; then
  echo "RELATORIO concluido. Nada foi alterado."
  echo "Revise os itens acima e rode com --apply para corrigir."
  exit 0
fi

echo "=============================================================="
echo " APLICANDO"
echo "=============================================================="
echo

# --- 1. leads da plataforma -------------------------------------------------
# mensagens primeiro (FK messages_lead_id_fkey), depois o lead.
echo ">> removendo leads da plataforma (dono + Cleo)..."
psql_ro <<SQL
begin;
create temp table _plataforma as
  select l.id
  from leads l
  join users u on u.id = l.user_id
  where l.phone = u.phone or l.phone = '${SECRETARY_PHONE}';

delete from messages where lead_id in (select id from _plataforma);
delete from follow_ups where lead_id in (select id from _plataforma);
delete from leads where id in (select id from _plataforma);
commit;
SQL
echo

# --- 2. nome do usuário -----------------------------------------------------
# Sem um nome real disponível, o correto é deixar NULL: a Cleo omite o nome do
# negócio na saudação (FIX-016) em vez de dizer "assistente de Seu Nome".
echo ">> limpando users.name que é rótulo do template..."
psql_ro -c "
  update users
  set name = null
  where name ~* '^[\[(<]?\s*(seu|sua)?\s*(nome|neg[oó]cio|servi[cç]os)[^a-z]*\$';
"
echo

# --- 3. negócios colapsados -------------------------------------------------
# Só descola quando os três campos são idênticos — caso em que não há
# informação recuperável. `services` fica com o texto original.
echo ">> descolando businesses com name/type/services iguais..."
psql_ro -c "
  update businesses
  set type = null
  where name is not null and name = type and name = services;
"
echo

# --- 4. leads de teste (opcional) -------------------------------------------
if [ "$REMOVER_TESTE" = "true" ]; then
  echo ">> removendo leads de teste..."
  psql_ro <<'SQL'
begin;
create temp table _teste as
  select id from leads where name ~* '^(cliente teste|robo|robô|teste)$';
delete from messages where lead_id in (select id from _teste);
delete from follow_ups where lead_id in (select id from _teste);
delete from leads where id in (select id from _teste);
commit;
SQL
  echo
else
  echo ">> leads de teste mantidos (use --remover-leads-de-teste para remover)"
  echo
fi

echo "=============================================================="
echo " Verificação pós-aplicação"
echo "=============================================================="
psql_ro -c "
  select
    (select count(*) from leads l join users u on u.id = l.user_id
      where l.phone = u.phone or l.phone = '${SECRETARY_PHONE}') as leads_da_plataforma,
    (select count(*) from users
      where name ~* '^[\[(<]?\s*(seu|sua)?\s*(nome|neg[oó]cio|servi[cç]os)[^a-z]*\$') as nomes_placeholder,
    (select count(*) from businesses
      where name is not null and name = type and name = services) as negocios_colapsados;
"
echo
echo "Saneamento concluído."
