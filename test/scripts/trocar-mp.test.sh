#!/usr/bin/env bash
#
# Teste do `scripts/trocar-mp.sh` — DEPLOY-008 T-4.
#
# POR QUE: este script mexe em CREDENCIAIS DE PAGAMENTO. Um bug aqui significa
# vender com credencial de teste (dinheiro não entra) ou testar com credencial de
# produção (o BUG-001: cartão de teste recusado e a conclusão errada de que "o
# cartão não funciona"). Ele precisa de teste próprio.
#
# Roda em diretório temporário: o script respeita `ENV_FILE`, e backup e arquivos
# de credencial ficam ao lado dele — então nada do `.env` real é tocado.
#
# Uso: bash test/scripts/trocar-mp.test.sh

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
ALVO_SCRIPT="$PROJECT_DIR/scripts/trocar-mp.sh"

FALHAS=0
TOTAL=0

ok()    { TOTAL=$((TOTAL+1)); echo "  ✓ $*"; }
falha() { TOTAL=$((TOTAL+1)); FALHAS=$((FALHAS+1)); echo "  ✗ $*"; }

verificar() { # verificar <descrição> <comando...>
  local desc="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$desc"; else falha "$desc"; fi
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ─── Fixtures ────────────────────────────────────────────────────────────────
criar_env() {
  cat > "$TMP/.env" <<'ENV'
NODE_ENV=production
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-producao-token
MERCADO_PAGO_WEBHOOK_SECRET=producao-secret
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=APP_USR-producao-public
ENV
}

criar_creds() {
  cat > "$TMP/.env.mp.sandbox" <<'ENV'
MERCADO_PAGO_ACCESS_TOKEN=TEST-sandbox-token
MERCADO_PAGO_WEBHOOK_SECRET=sandbox-secret
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=TEST-sandbox-public
ENV
  cat > "$TMP/.env.mp.production" <<'ENV'
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-producao-token
MERCADO_PAGO_WEBHOOK_SECRET=producao-secret
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=APP_USR-producao-public
ENV
}

reset_fixtures() {
  rm -f "$TMP"/.env "$TMP"/.env.mp.* "$TMP"/.env.creds.*
  criar_env
  criar_creds
}

rodar() { ENV_FILE="$TMP/.env" bash "$ALVO_SCRIPT" "$@"; }

echo "━━━ trocar-mp.sh — DEPLOY-008 ━━━"

# ─── CA-1 / CA-6: .env ausente e guarda de produção ──────────────────────────
reset_fixtures
rm -f "$TMP/.env"
if ENV_FILE="$TMP/.env" bash "$ALVO_SCRIPT" status >/dev/null 2>&1; then
  falha "sem .env deveria falhar"
else
  ok "sem .env falha em vez de criar um vazio"
fi

reset_fixtures
if rodar sandbox >/dev/null 2>&1; then
  falha "sandbox com NODE_ENV=production deveria ser recusado (CA-6)"
else
  ok "recusa sandbox com NODE_ENV=production (CA-6)"
fi

# Nada foi alterado pela recusa
if grep -q '^MERCADO_PAGO_ACCESS_TOKEN=APP_USR-producao-token' "$TMP/.env"; then
  ok "recusa não altera credencial de produção"
else
  falha "recusa alterou o .env"
fi

# ─── CA-6: --force permite ───────────────────────────────────────────────────
reset_fixtures
if rodar sandbox --force >/dev/null 2>&1; then
  ok "sandbox com --force é aceito (CA-6)"
else
  falha "sandbox com --force deveria ser aceito"
fi

# ─── CA-2: as 3 variáveis trocam JUNTAS ──────────────────────────────────────
if grep -q '^MERCADO_PAGO_ACCESS_TOKEN=TEST-sandbox-token' "$TMP/.env" &&
   grep -q '^MERCADO_PAGO_WEBHOOK_SECRET=sandbox-secret' "$TMP/.env" &&
   grep -q '^NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=TEST-sandbox-public' "$TMP/.env"; then
  ok "as 3 variáveis mudaram juntas (CA-2)"
else
  falha "troca parcial das variáveis (CA-2)"
fi

# ─── CA-3: marcador para o frontend ──────────────────────────────────────────
if grep -q '^NEXT_PUBLIC_MP_AMBIENTE=sandbox$' "$TMP/.env"; then
  ok "grava NEXT_PUBLIC_MP_AMBIENTE=sandbox — o checkout mostra o aviso (CA-3)"
else
  falha "não gravou NEXT_PUBLIC_MP_AMBIENTE (CA-3)"
fi

if grep -q '^# MP_AMBIENTE=sandbox$' "$TMP/.env"; then
  ok "grava o marcador humano # MP_AMBIENTE (CA-1)"
else
  falha "não gravou # MP_AMBIENTE"
fi

# ─── backup das credenciais anteriores ───────────────────────────────────────
if ls "$TMP"/.env.creds.* >/dev/null 2>&1; then
  ok "guarda backup das credenciais anteriores"
else
  falha "não criou backup"
fi

# ─── status reporta o ambiente ───────────────────────────────────────────────
# Captura primeiro, grep depois.
#
# POR QUE não `rodar status | grep -q`: com `set -o pipefail`, o `grep -q` sai
# assim que encontra o match e fecha o pipe; o `bash` do script recebe SIGPIPE
# (exit 141) e derruba a pipeline — o teste falharia com o conteúdo correto.
status_out="$(rodar status 2>&1)"
if printf '%s' "$status_out" | grep -qi 'sandbox'; then
  ok "status identifica sandbox (e avisa para não vender)"
else
  falha "status não identificou o ambiente"
fi

# ─── Placeholder não é "sandbox ativo" ───────────────────────────────────────
#
# Regressão real: o .env.local nasce com `TEST-SUBSTITUA-...` para satisfazer o
# `z.string().min(1)` do schema sem guardar credencial. O `detectar()` casava
# `TEST-*` e anunciava "SANDBOX ATIVO" para um arquivo sem credencial nenhuma —
# o operador acharia que estava configurado.
reset_fixtures
sed -i 's|^MERCADO_PAGO_ACCESS_TOKEN=.*|MERCADO_PAGO_ACCESS_TOKEN=TEST-SUBSTITUA-pelo-token-de-SANDBOX|' "$TMP/.env"
ph_out="$(rodar status 2>&1)"
if printf '%s' "$ph_out" | grep -q 'PLACEHOLDER' &&
   ! printf '%s' "$ph_out" | grep -q 'SANDBOX ATIVO'; then
  ok "placeholder é identificado como PLACEHOLDER, não como sandbox ativo"
else
  falha "placeholder confundido com sandbox ativo"
fi

# ─── CA-8: volta para produção ───────────────────────────────────────────────
if rodar production >/dev/null 2>&1 &&
   grep -q '^MERCADO_PAGO_ACCESS_TOKEN=APP_USR-producao-token' "$TMP/.env" &&
   grep -q '^NEXT_PUBLIC_MP_AMBIENTE=production$' "$TMP/.env"; then
  ok "volta para produção e reescreve o marcador (CA-8)"
else
  falha "não voltou para produção"
fi

echo
echo "  $((TOTAL-FALHAS))/$TOTAL testes passaram"
[ "$FALHAS" -eq 0 ] || exit 1
