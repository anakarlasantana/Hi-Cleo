#!/bin/bash
# ===========================================
# Hi Cleo — Trocar o dominio publico (sslip.io -> hicleo.com.br)
# ===========================================
# Uso:
#   bash scripts/trocar-dominio.sh                    # simula (nao altera nada)
#   bash scripts/trocar-dominio.sh --apply            # aplica
#   bash scripts/trocar-dominio.sh --apply --dominio https://meu.dominio.com
#
# POR QUE existe: NEXT_PUBLIC_* e BUILD-TIME. Editar o .env e dar `restart` NAO
# muda o bundle do frontend — o site continua chamando a URL antiga. Este script
# faz a sequencia certa: valida DNS -> troca .env -> rebuild -> recria -> valida.

set -euo pipefail

NOVO_DOMINIO="https://hicleo.com.br"
ANTIGO_DOMINIO="https://hicleo.147-15-55-124.sslip.io"
APLICAR=0
COMPOSE="docker-compose.prod.yml"

for arg in "$@"; do
  case "$arg" in
    --apply) APLICAR=1 ;;
    --dominio) shift; NOVO_DOMINIO="$1" ;;
    --dominio=*) NOVO_DOMINIO="${arg#*=}" ;;
    *) echo "❌ argumento desconhecido: $arg"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

log()  { echo -e "\n\033[1;32m$*\033[0m"; }
warn() { echo -e "\033[1;33m⚠️  $*\033[0m"; }
fail() { echo -e "\n\033[1;31m❌ $*\033[0m"; exit 1; }

HOST="$(echo "$NOVO_DOMINIO" | sed -E 's#https?://##; s#/.*##')"

log "0/5 Pré-checagens"
echo "  destino : $NOVO_DOMINIO"
echo "  host    : $HOST"
[ -f .env ] || fail ".env não encontrado"
[ "$APLICAR" -eq 1 ] || warn "modo SIMULAÇÃO — nada será alterado (use --apply)"

# O DNS precisa resolver ANTES: o Caddy só emite o certificado quando o host
# aponta para cá, e sem TLS o frontend não valida.
log "1/5 DNS de $HOST"
if getent hosts "$HOST" >/dev/null 2>&1; then
  IP=$(getent hosts "$HOST" | awk '{print $1}' | head -1)
  echo "  ✅ resolve para $IP"
else
  fail "$HOST ainda não resolve. Configure o DNS (ver spec/DEPLOY-003/RUNBOOK.md) e tente de novo."
fi

log "2/5 URL atual no .env"
grep -E '^(SITE_URL|CHECKOUT_URL|CORS_ORIGIN|NEXT_PUBLIC_API_URL|NEXT_PUBLIC_SITE_URL)=' .env | sed 's/^/  /'

if [ "$APLICAR" -eq 0 ]; then
  log "SIMULAÇÃO — o que seria feito"
  echo "  • trocar '$ANTIGO_DOMINIO' por '$NOVO_DOMINIO' no .env"
  echo "  • rebuild do frontend (NEXT_PUBLIC_* é build-time)"
  echo "  • recriar frontend + backend"
  echo "  • validar https://$HOST e https://www.$HOST"
  echo ""
  echo "Para aplicar: bash scripts/trocar-dominio.sh --apply"
  exit 0
fi

log "3/5 Trocar o domínio no .env"
cp .env ".env.bak.$(date +%Y%m%d-%H%M%S)"
sed -i "s|${ANTIGO_DOMINIO}|${NOVO_DOMINIO}|g" .env
grep -E '^(SITE_URL|CHECKOUT_URL|CORS_ORIGIN|NEXT_PUBLIC_API_URL|NEXT_PUBLIC_SITE_URL)=' .env | sed 's/^/  /'

log "4/5 Rebuild do frontend (NEXT_PUBLIC_* é embutido no build)"
NODE_OPTIONS="--max-old-space-size=3072" docker compose -f "$COMPOSE" build frontend
docker compose -f "$COMPOSE" up -d --no-deps frontend backend

log "5/5 Validação"
sleep 8
ok=0
check() { printf "  %-46s " "$1"; code=$(curl -sk -m 15 -o /dev/null -w '%{http_code}' "$1" || true); echo "$code"; [ "$code" = "$2" ] && ok=$((ok+1)); }

check "https://$HOST/" "$(echo 200)"
check "https://$HOST/api/activation/plans" "200"
check "https://www.$HOST/" "301"
check "https://147-15-55-124.sslip.io/health" "200"

echo ""
echo "  $ok/4 verificações passaram"
[ "$ok" -ge 3 ] || warn "revise: o frontend pode ainda estar com o bundle antigo (log acima)"

cat <<EOF

Próximos passos manuais:
  • Webhook do Mercado Pago: atualizar a URL no painel para ${NOVO_DOMINIO}/webhooks/mercadopago
  • Bloco de fallback no Caddy pode ser removido:
      sudo nano /etc/caddy/Caddyfile
      sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
EOF
