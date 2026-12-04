#!/bin/bash
# ===========================================
# Hi Cleo — Deploy de produção (VPS)
# ===========================================
# Uso:
#   bash scripts/deploy.sh              # atualiza código e sobe tudo
#   bash scripts/deploy.sh --no-pull    # sem git pull (deploy do que está no disco)
#   bash scripts/deploy.sh --logs       # acompanha os logs ao final
#
# O que faz (idempotente):
#  1. Confere pré-requisitos (.env, certificados, docker)
#  2. git pull (ff-only) — aborta se houver conflito/diff local
#  3. build das imagens (backend inclui migrations/seeds; frontend inlina NEXT_PUBLIC_*)
#  4. docker compose up -d (o serviço `migrate` roda e o backend só sobe se ela passar)
#  5. espera /health e mostra o resumo; limpa imagens antigas

set -euo pipefail

COMPOSE_FILE="docker-compose.prod.yml"
HEALTH_URL="${HEALTH_URL:-http://localhost:3001/health}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"
DO_PULL=1
SHOW_LOGS=0

for arg in "$@"; do
  case "$arg" in
    --no-pull) DO_PULL=0 ;;
    --logs) SHOW_LOGS=1 ;;
    *) echo "❌ argumento desconhecido: $arg"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

log()  { echo -e "\n\033[1;32m$*\033[0m"; }
fail() { echo -e "\n\033[1;31m❌ $*\033[0m"; exit 1; }

# --- 1. Pré-requisitos ----------------------------------------------------
log "1/5 Pré-requisitos"
[ -f .env ] || fail ".env não encontrado. Use: cp .env.example .env"

# Guardas que BLOQUEIAM (DEPLOY-004 CA-7). Antes eram apenas avisos: um build
# com NEXT_PUBLIC_API_URL sem https embutia "localhost" no bundle e o site
# subia quebrado sem ninguém perceber.
grep -q '^NODE_ENV=production' .env \
  || fail "NODE_ENV deve ser 'production' no .env"
grep -qE '^NEXT_PUBLIC_API_URL=https://' .env \
  || fail "NEXT_PUBLIC_API_URL ausente ou sem https — o build embutiria localhost no frontend"
grep -qE '^CORS_ORIGIN=https://' .env \
  || fail "CORS_ORIGIN ausente ou sem domínio https — o navegador bloquearia a API"
grep -qE '^WEBHOOK_URL=http://backend:3001/' .env \
  || fail "WEBHOOK_URL deve ser interno (http://backend:3001/...) — validateInternalOrigin rejeita origem externa com 403"

if [ "$(stat -c '%a' .env)" != "600" ]; then
  echo "  ⚠️  .env está com permissão $(stat -c '%a' .env); recomendado 600"
fi

# Variáveis que o env.ts exige como z.string().min(1): sem elas o backend entra
# em crash loop e o sintoma só aparece no log do container (DEPLOY-004 CA-9).
for obrig in GEMINI_API_KEY MERCADO_PAGO_ACCESS_TOKEN MERCADO_PAGO_WEBHOOK_SECRET EVOLUTION_API_KEY; do
  grep -qE "^${obrig}=..+" .env || fail "$obrig vazia — o backend não sobe (env.ts exige .min(1))"
done

# Placeholders destravam a validação de infra, mas NÃO a venda.
if grep -qE '^[A-Z_]+=PLACEHOLDER' .env; then
  echo "  ⚠️  há credenciais PLACEHOLDER no .env — infra ok, venda NÃO (ver DEPLOY-005)"
fi

command -v docker >/dev/null || fail "Docker não instalado (ver spec DEPLOY-001)"
docker compose version >/dev/null 2>&1 || fail "'docker compose' (v2+) não encontrado"
echo "  ✅ pré-requisitos verificados"

# --- Guarda de horário (DEPLOY-002 CA-6 / FEAT-028 CA-7) -------------------
# A VPS é compartilhada com o Affiliate, que tem janelas quentes 12-14h e
# 19-22h. O `next build` satura os 2 vCPU nesses horários.
if [ "${FORCE_BUILD:-0}" != "1" ]; then
  hora=$(date +%H)
  if [ "$hora" -ge 12 ] && [ "$hora" -lt 14 ] || [ "$hora" -ge 19 ] && [ "$hora" -lt 22 ]; then
    fail "janela quente do Affiliate ($(date +%H:%M)). Use FORCE_BUILD=1 para ignorar."
  fi
fi

# --- 2. Código ------------------------------------------------------------
if [ "$DO_PULL" -eq 1 ]; then
  log "2/5 Atualizando código (git pull --ff-only)"
  if [ -n "$(git status --porcelain)" ]; then
    fail "há alterações locais no servidor. Guarde/descarte antes de atualizar (ou use --no-pull)"
  fi
  git pull --ff-only
else
  log "2/5 git pull ignorado (--no-pull)"
fi
echo "  commit: $(git rev-parse --short HEAD) — $(git log -1 --pretty=%s)"

# --- 3. Build -------------------------------------------------------------
log "3/5 Build das imagens (backend: migrations/seeds · frontend: NEXT_PUBLIC_*)"
# O container `builder` NÃO tem teto de cgroup: sem NODE_OPTIONS o Node cresce
# até o OOM killer decidir (e o alvo pode ser o Chromium do Affiliate).
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f "$COMPOSE_FILE" build backend frontend migrate

# --- 4. Subir -------------------------------------------------------------
log "4/5 Subindo serviços (migrate → backend → frontend) · Caddy no host faz o TLS"
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans

# --- 5. Healthcheck -------------------------------------------------------
log "5/5 Aguardando ${HEALTH_URL} (até ${HEALTH_TIMEOUT}s)"
deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
until curl -sf "$HEALTH_URL" >/dev/null 2>&1; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo ""
    docker compose -f "$COMPOSE_FILE" ps
    docker compose -f "$COMPOSE_FILE" logs --tail=40 backend migrate
    fail "backend não ficou saudável em ${HEALTH_TIMEOUT}s"
  fi
  sleep 3
done

echo ""
docker compose -f "$COMPOSE_FILE" ps
echo ""
echo "🌱 Migrations/seeds (última execução):"
docker compose -f "$COMPOSE_FILE" logs --tail=6 migrate 2>/dev/null | sed 's/^/   /'

docker image prune -f >/dev/null 2>&1 || true

log "Deploy concluído ✅  ($(git rev-parse --short HEAD))"

if [ "$SHOW_LOGS" -eq 1 ]; then
  docker compose -f "$COMPOSE_FILE" logs -f backend
fi
