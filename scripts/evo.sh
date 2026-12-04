#!/usr/bin/env bash
#
# Manipula a instância WhatsApp (Evolution API) — LOCAL e PRODUÇÃO.
#
# POR QUE existe: a Evolution só tem `expose` no compose de produção (nada
# publicado no host) e o container do backend é Alpine, sem `curl`. Consultar o
# estado exigia um one-liner de `node` dentro do container. Este script fixa isso
# e funciona nos dois ambientes (os nomes de container são iguais).
#
# Uso:
#   bash scripts/evo.sh sessoes                  # instâncias no banco + status
#   bash scripts/evo.sh instancias               # instâncias na Evolution
#   bash scripts/evo.sh estado <instancia>
#   bash scripts/evo.sh qr <instancia>           # QR para reconectar (base64)
#   bash scripts/evo.sh logout <instancia>       # DESCONECTA (exige QR depois)
#   bash scripts/evo.sh restart <instancia>
#
# Produção (execute no servidor):
#   ssh ... 'cd /opt/hi-cleo && bash scripts/evo.sh sessoes'

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

ACAO="${1:-sessoes}"
INST="${2:-}"

log()  { echo -e "\n\033[1;32m$*\033[0m"; }
warn() { echo -e "\033[1;33m⚠️  $*\033[0m"; }
fail() { echo -e "\n\033[1;31m❌ $*\033[0m"; exit 1; }

# --- Sessões no banco (não precisa da Evolution) ------------------------------
if [ "$ACAO" = "sessoes" ]; then
  log "Sessões WhatsApp no banco"
  docker exec hicleo-app-db psql -U hicleo -d hicleo -c \
    "select instance_name, status,
            connected_at::timestamp(0)    as conectada,
            disconnected_at::timestamp(0) as desconectada
       from whatsapp_sessions
      order by instance_name;" || fail "não consegui consultar o banco (container hicleo-app-db de pé?)"
  exit 0
fi

case "$ACAO" in
  instancias|estado|qr|logout|restart) ;;
  -h|--help|help) sed -n '2,26p' "$0"; exit 0 ;;
  *) fail "ação desconhecida: $ACAO (use: sessoes|instancias|estado|qr|logout|restart)" ;;
esac

[ "$ACAO" = "instancias" ] || [ -n "$INST" ] || fail "informe a instância. Veja: bash scripts/evo.sh sessoes"

if [ "$ACAO" = "logout" ]; then
  warn "logout DESCONECTA o número. Para religar será preciso escanear o QR de novo."
fi

# --- Chamadas à Evolution, de dentro da rede ---------------------------------
# O backend já tem EVOLUTION_API_URL e EVOLUTION_API_KEY no ambiente: é o único
# container com acesso à API e com node disponível.
docker exec -i \
  -e EVO_ACAO="$ACAO" \
  -e EVO_INST="$INST" \
  hicleo-backend node - <<'JS' || fail "falha ao falar com a Evolution (backend de pé?)"
const url = process.env.EVOLUTION_API_URL;
const key = process.env.EVOLUTION_API_KEY || '';
const acao = process.env.EVO_ACAO;
const inst = process.env.EVO_INST;

const rotas = {
  instancias: { metodo: 'GET',    path: () => '/instance/fetchInstances' },
  estado:     { metodo: 'GET',    path: () => `/instance/connectionState/${inst}` },
  qr:         { metodo: 'GET',    path: () => `/instance/connect/${inst}` },
  logout:     { metodo: 'DELETE', path: () => `/instance/logout/${inst}` },
  restart:    { metodo: 'POST',   path: () => `/instance/restart/${inst}` },
};

(async () => {
  const rota = rotas[acao];
  if (!rota) throw new Error(`ação desconhecida: ${acao}`);

  const resposta = await fetch(`${url}${rota.path()}`, {
    method: rota.metodo,
    headers: { apikey: key, 'Content-Type': 'application/json' },
  });
  const corpo = await resposta.text();

  if (acao === 'qr') {
    // O QR é um data-URL base64 enorme: mostra só o começo e o tamanho.
    const qr = (() => { try { const j = JSON.parse(corpo); return j.base64 || j.qrcode?.base64 || ''; } catch { return ''; } })();
    if (qr) {
      console.log(`HTTP ${resposta.status} — QR recebido (${Math.round(qr.length / 1024)} KB)`);
      console.log(`${qr.slice(0, 60)}...`);
      console.log('Abra a página de conexão no navegador para escanear — o QR não é logado por segurança.');
      return;
    }
  }

  if (acao === 'instancias') {
    // Tabela curta: nome + estado. O JSON completo é ilegível no terminal.
    const lista = JSON.parse(corpo);
    const itens = Array.isArray(lista) ? lista : [lista];
    console.log(`HTTP ${resposta.status} — ${itens.length} instância(s)\n`);
    for (const i of itens) {
      const nome = i.name || i.instanceName || i.instance?.instanceName || '(sem nome)';
      const estado = i.connectionStatus || i.instance?.state || i.state || '?';
      console.log(`  ${String(nome).padEnd(46)} ${estado}`);
    }
    return;
  }

  console.log(`HTTP ${resposta.status}`);
  try { console.log(JSON.stringify(JSON.parse(corpo), null, 2).slice(0, 1500)); }
  catch { console.log(corpo.slice(0, 800)); }
})().catch((e) => { console.log('ERRO', e.message); process.exit(1); });
JS
