#!/bin/bash
# ===========================================
# Hi Cleo — Trocar credenciais do Mercado Pago (sandbox <-> production)
# ===========================================
# POR QUE existe: em 02/12/2026 o teste de cartão deu 422 'unprocessable_content'.
# O cartão foi tokenizado (Public Key certa), mas o cartão de TESTE rodava contra
# credencial de PRODUÇÃO. O 422 não diz "cartão de teste" — custa horas.
#
# Uso:
#   bash scripts/trocar-mp.sh status         # mostra o ambiente ativo
#   bash scripts/trocar-mp.sh sandbox        # troca para credenciais de teste
#   bash scripts/trocar-mp.sh production     # volta para produção
#   bash scripts/trocar-mp.sh sandbox --force  # permite com NODE_ENV=production
#
# ⚠️ As 3 variáveis mudam JUNTAS. Public Key é build-time → exige rebuild.
# ⚠️ As credenciais anteriores são guardadas em .env.creds.<ambiente>.<carimbo>

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE=".env"
VARS=(MERCADO_PAGO_ACCESS_TOKEN MERCADO_PAGO_WEBHOOK_SECRET NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY)

log()  { echo -e "\n\033[1;32m$*\033[0m"; }
warn() { echo -e "\033[1;33m⚠️  $*\033[0m"; }
fail() { echo -e "\n\033[1;31m❌ $*\033[0m"; exit 1; }

# --- Detecta o ambiente ativo pela credencial ---------------------------------
detectar() {
  local tok
  tok=$(grep -E '^MERCADO_PAGO_ACCESS_TOKEN=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)

  if [ -z "$tok" ]; then
    echo "VAZIO"
  elif [[ "$tok" == TEST-* ]]; then
    echo "SANDBOX"          # token de teste do tipo TEST-...
  elif [[ "$tok" == APP_USR-* ]]; then
    # APP_USR- é usado nos DOIS mundos. Diferencia pelo Public Key: em sandbox
    # a chave vem da aplicação de teste; em produção, da conta real.
    # Como não dá para saber pelo formato, o script grava um marcador.
    grep -q '^# MP_AMBIENTE=sandbox' "$ENV_FILE" 2>/dev/null && echo "SANDBOX" || echo "PRODUCAO"
  else
    echo "DESCONHECIDO"
  fi
}

case "${1:-status}" in
  status)
    log "Ambiente do Mercado Pago"
    amb=$(detectar)
    echo "  detectado : $amb"
    echo "  access token : $(grep -E '^MERCADO_PAGO_ACCESS_TOKEN=' "$ENV_FILE" | cut -d= -f2- | head -c 10)..."
    echo "  public key   : $(grep -E '^NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=' "$ENV_FILE" | cut -d= -f2- | head -c 10)..."
    echo "  webhook secret: $(grep -cE '^MERCADO_PAGO_WEBHOOK_SECRET=..+' "$ENV_FILE") definido"
    echo ""
    if [ "$amb" = "SANDBOX" ]; then
      warn "SANDBOX ATIVO — NÃO VENDA NESTE ESTADO (pagamento real não processa)"
    fi
    ;;

  sandbox|production)
    ALVO="${1^^}"
    [ -f "$ENV_FILE" ] || fail ".env não encontrado"

    # Guarda contra trocar para sandbox sem querer em produção
    if [ "$ALVO" = "SANDBOX" ] && grep -q '^NODE_ENV=production' "$ENV_FILE" && [[ "${2:-}" != "--force" ]]; then
      fail "NODE_ENV=production e você pediu sandbox. Use --force se for intencional."
    fi

    CARIMBO=$(date +%Y%m%d-%H%M%S)
    BACKUP=".env.creds.$(detectar | tr '[:upper:]' '[:lower:]').$CARIMBO"
    cp "$ENV_FILE" "$BACKUP"
    log "Credenciais atuais guardadas em $BACKUP"

    CREDS=".env.mp.$([ "$ALVO" = "SANDBOX" ] && echo sandbox || echo production)"
    [ -f "$CREDS" ] || fail "arquivo $CREDS não existe. Crie com as 3 variáveis do ambiente $ALVO (ver docs/tecnico/credenciais-teste-mercadopago.md)"

    # Aplica as 3 juntas (CA-2)
    for v in "${VARS[@]}"; do
      novo=$(grep -E "^${v}=" "$CREDS" | cut -d= -f2-)
      [ -n "$novo" ] || fail "$v vazia em $CREDS"
      sed -i "s|^${v}=.*|${v}=${novo}|" "$ENV_FILE"
    done

    # Marcador de ambiente (o APP_USR- não distingue sozinho)
    sed -i '/^# MP_AMBIENTE=/d' "$ENV_FILE"
    echo "# MP_AMBIENTE=$([ "$ALVO" = "SANDBOX" ] && echo sandbox || echo production)" >> "$ENV_FILE"

    log "Credenciais de $ALVO aplicadas"

    if [ "$ALVO" = "SANDBOX" ]; then
      warn "Para o cartão funcionar: e-mail @testuser.com e titular APRO/OTHE"
      warn "Public Key é BUILD-TIME — rebuild necessário:"
      echo "     NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build frontend"
    fi
    echo "  reinicie: docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend"
    ;;

  *)
    fail "uso: $0 status|sandbox|production [--force]"
    ;;
esac
