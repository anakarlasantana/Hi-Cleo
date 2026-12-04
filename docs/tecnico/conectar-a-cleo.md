# Conectar a Cleo (instância `secretary`)

> Runbook do DEPLOY-007. Substitui o túnel SSH + Evolution Manager.

## Por que existe

Conectar o número da Cleo exigia:

```bash
ssh -L 8080:<ip-do-container>:8080 root@<vps>   # + login no Evolution Manager
```

Três problemas nesse caminho, todos vividos em 02/12/2026:

| Problema | Efeito |
| :--- | :--- |
| IP do container muda a cada recriação | o túnel quebra sozinho depois de todo deploy |
| API Key tem de ser a do **servidor** | copiada do `.env` local → *invalid credentials* |
| Nada no produto documentava o passo | quem entrava de férias não conseguia reconectar |

## Pré-requisito: `ADMIN_TOKEN`

```bash
cd /opt/hi-cleo
# gerar (só se ainda não existir)
openssl rand -hex 32
# gravar no .env:  ADMIN_TOKEN=<valor>
sudo docker compose -f docker-compose.prod.yml up -d backend
```

Sem `ADMIN_TOKEN` a rota `/api/admin/*` responde **404** — não existe fallback
permissivo.

Ler o token atual (nunca versionar):

```bash
grep '^ADMIN_TOKEN=' /opt/hi-cleo/.env | cut -d= -f2-
```

## Conectar

1. Abra `https://<host>/admin/conectar?token=<ADMIN_TOKEN>` no computador.
2. No celular do **chip da Cleo**: WhatsApp → **Aparelhos conectados** →
   **Conectar aparelho** → escaneie o QR.
3. A tela atualiza sozinha a cada 3 s e para quando o estado vira `open`.

O QR é do número **da Cleo**, não do dono. Para o dono/colaborador, o caminho é
`/conectar?code=<CODIGO>` ou `/conectar/convite?token=<TOKEN>`.

## Verificar sem abrir o navegador

```bash
T=$(grep '^ADMIN_TOKEN=' /opt/hi-cleo/.env | cut -d= -f2-)
curl -s -H "X-Admin-Token: $T" https://<host>/api/admin/conectar/estado
# {"state":"open","numeroEsperado":"558597914065","conectado":true}

# sem token: 404 (a rota nem confirma que existe)
curl -s -o /dev/null -w '%{http_code}\n' https://<host>/api/admin/conectar/qr
```

O `numeroEsperado` é o `SECRETARY_PHONE` — é o número **configurado**, não um
valor lido da Evolution (a instância `secretary` não tem linha em
`whatsapp_sessions`).

## O que a rota NÃO faz

- Não conecta instância de usuário (`user-<id>`) nem de convite — por construção:
  o nome da instância não entra por parâmetro.
- Não substitui o monitor de conexão. Ele continua reconciliando o estado a cada
  ciclo (FIX-009).

## Se o QR não aparecer

| Sintoma | Causa provável |
| :--- | :--- |
| `state: open` e sem QR | já está conectado — nada a fazer |
| `qrCode: null` com `state: close` | a Evolution não devolveu QR; clicar em "Gerar novo QR" |
| 404 no navegador | token errado ou `ADMIN_TOKEN` ausente no `.env` do backend |
| 500 ao gerar | ver `docker compose logs backend` — o QR nunca é logado |

## Segurança

- Token vai no header `X-Admin-Token` nas chamadas; a página lê da URL porque é
  um link de emergência. `noindex` na rota impede que o link caia em buscador.
- Rate limit de 10/min por IP; estourar responde 404, não 429 (não revela nada).
- Trocar `ADMIN_TOKEN` invalida links antigos na hora.
