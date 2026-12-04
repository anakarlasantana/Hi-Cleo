#!/usr/bin/env bash
#
# Sobe o ambiente LOCAL do Hi Cleo com o arquivo de ambiente certo.
#
# POR QUE existe: `docker compose` substitui ${VAR} do compose a partir de um
# `.env` na raiz — mesmo quando o `env_file:` do serviço aponta para outro
# arquivo. Com dois arquivos (`.env.local` no dev, `.env` no servidor), rodar
# `docker compose up` direto no notebook leria o `.env` e misturaria credencial
# de producao com ambiente local. Foi essa mistura que fez um cartao de teste
# rodar contra conta real (BUG-001).
#
# Este wrapper fixa `--env-file .env.local`. Use SEMPRE ele no dia a dia.
#
# Uso:
#   bash scripts/dev.sh up -d --build
#   bash scripts/dev.sh logs -f backend
#   bash scripts/dev.sh down
#   bash scripts/dev.sh --check          # só mostra qual arquivo será usado
#   bash scripts/dev.sh ps

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

ENV_LOCAL=".env.local"
ENV_PROD=".env"
COMPOSE="docker-compose.yml"

log()  { echo -e "\n\033[1;32m$*\033[0m"; }
warn() { echo -e "\033[1;33m⚠️  $*\033[0m"; }
fail() { echo -e "\n\033[1;31m❌ $*\033[0m"; exit 1; }

[ -f "$ENV_LOCAL" ] || fail "$ENV_LOCAL não encontrado.
  Crie a partir do exemplo:  cp .env.example $ENV_LOCAL
  Depois preencha os segredos (NUNCA use credencial de produção aqui)."

if [ "${1:-}" = "--check" ]; then
  log "Ambiente local do Hi Cleo"
  echo "  arquivo de ambiente : $ENV_LOCAL"
  echo "  compose             : $COMPOSE"
  echo "  variáveis definidas : $(grep -cE '^[A-Z_]+=' "$ENV_LOCAL")"
  echo "  NODE_ENV            : $(grep -E '^NODE_ENV=' "$ENV_LOCAL" | cut -d= -f2-)"
  echo "  SITE_URL            : $(grep -E '^SITE_URL=' "$ENV_LOCAL" | cut -d= -f2-)"
  if grep -qE '^SITE_URL=https://hicleo\.com\.br' "$ENV_LOCAL"; then
    warn "SITE_URL aponta para PRODUÇÃO dentro do arquivo local"
  fi
  if grep -qE '^MERCADO_PAGO_ACCESS_TOKEN=APP_USR-' "$ENV_LOCAL"; then
    warn "há Access Token de PRODUÇÃO no arquivo local — cartão de teste vai dar bin_not_found (BUG-001)"
  fi
  if [ -f "$ENV_PROD" ]; then
    echo
    warn "existe também um '$ENV_PROD' nesta máquina."
    echo "     Ele é o arquivo do SERVIDOR e não deve ser usado aqui."
    echo "     Este script ignora ele (usa --env-file $ENV_LOCAL)."
  fi
  exit 0
fi

[ $# -gt 0 ] || fail "informe o comando do compose. Ex.: bash scripts/dev.sh up -d --build"

log "docker compose — ambiente LOCAL ($ENV_LOCAL)"
docker compose --env-file "$ENV_LOCAL" -f "$COMPOSE" "$@"
