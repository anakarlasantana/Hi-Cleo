# Guia de configuração do DNS — `hicleo.com.br`

> **Status em 02/12/2026:** domínio registrado no Registro.br (SOA `a.auto.dns.br`), **sem registro A**.
> O Hi Cleo está no ar pelo fallback `https://hicleo.147-15-55-124.sslip.io` (200 OK).
>
> **Estes passos são manuais** — exigem login no Registro.br e (opcionalmente) no Cloudflare.
> Nenhum deles pode ser feito por SSH.

---

## O dado que tudo depende

| Item | Valor |
| :--- | :--- |
| IP público da VPS | **`147.15.55.124`** |
| IP privado (NAT OCI) | `10.0.0.114` |
| Caddy | `:80` / `:443` no host, serve frontend `127.0.0.1:3100` e backend `127.0.0.1:3101` |
| Fallback funcionando | `https://hicleo.147-15-55-124.sslip.io` (200) |

---

## Caminho A — Direto no Registro.br (5 min, sem CDN)

O Registro.br só aponta nome → IP. **Não faz proxy, cache nem DDoS.** É o caminho mais rápido e não
quebra nada do Affiliate.

**Passo 1.** Entre em `registro.br` → `Meus domínios` → `hicleo.com.br` → aba **DNS**.

**Passo 2.** Em *Editar Zona*, crie dois registros:

| Nome | Tipo | Dados |
| :--- | :--- | :--- |
| *(vazio — a raiz do domínio)* | `A` | `147.15.55.124` |
| `www` | `A` | `147.15.55.124` |

**Passo 3.** Salve e aguarde a propagação (TTL padrão do Registro.br: **1 h**, normalmente ativo em
minutos).

**Passo 4.** Confirme da VPS:

```bash
getent hosts hicleo.com.br        # deve resolver
curl -sI https://hicleo.com.br | head -1    # 200
```

O Caddy emite o certificado Let's Encrypt **automaticamente** quando o DNS passar a apontar — não há
passo de certificado.

---

## Caminho B — Cloudflare na frente (recomendado a médio prazo)

Traz cache (alivia os **2 vCPU**), DDoS e esconde o IP. Exige **delegar os nameservers**, o que troca
quem responde pelo domínio.

**Passo 1.** Crie conta em `cloudflare.com` → `Add a site` → `hicleo.com.br` → plano **Free**.

**Passo 2.** O Cloudflare vai mostrar dois nameservers, por exemplo:

```
ada.ns.cloudflare.com
bob.ns.cloudflare.com
```

**Passo 3.** No Registro.br → `hicleo.com.br` → **Alterar servidores DNS** → substitua
`a.auto.dns.br` e `b.auto.dns.br` pelos dois da Cloudflare.

**Passo 4.** No painel Cloudflare → **DNS** → crie:

| Tipo | Nome | Conteúdo | Proxy |
| :--- | :--- | :--- | :--- |
| A | `hicleo.com.br` (`@`) | `147.15.55.124` | 🟠 **ON** |
| A | `www` | `147.15.55.124` | 🟠 **ON** |

**Passo 5.** Configurações obrigatórias no Cloudflare:

| Onde | Ajuste | Por quê |
| :--- | :--- | :--- |
| SSL/TLS → Overview | **Full (strict)** | O Caddy já tem cert válido; `Flexible` cria loop de redirect |
| SSL/TLS → Edge Certificates | **Always Use HTTPS: ON** | força https |
| Rules → Cache Rules | **Bypass** em `hicleo.com.br/api/*` e `/webhooks/*` | polling de pagamento não pode ser cacheado |
| Network | **WebSockets: ON** | SSE do QR Code |

**Passo 6.** ⚠️ **O Affiliate NÃO entra no Cloudflare.** `147-15-55-124.sslip.io` deve continuar
resolvendo direto para `147.15.55.124`. Se esse domínio for movido para o Cloudflare, deixe-o em
**DNS Only** (nuvem cinza) — proxy laranja quebra o `/webhooks/instagram` e o download de mídia da
Meta (erro 9004).

---

## Qual escolher

| | A — Registro.br | B — Cloudflare |
| :--- | :--- | :--- |
| Tempo | **5 min** | 15 min + propagação de NS (pode levar horas) |
| Cache / 2 vCPU | ❌ | ✅ ajuda |
| DDoS | ❌ | ✅ |
| Esconde o IP | ❌ | ✅ |
| Risco de quebrar o Affiliate | **nenhum** | baixo, se `sslip.io` ficar DNS Only |
| Reverzível | sim (apagar A) | sim (voltar NS) |

> **Recomendação:** **Caminho A agora** (para o domínio funcionar hoje e você começar a vender) e
> **Caminho B depois**, com calma, quando houver clientes. Os dois convivem: migrar para o Cloudflare
> mais tarde só troca quem responde pelo DNS.

---

## Depois do DNS: os 4 passos no servidor

Assim que `hicleo.com.br` resolver, troque as variáveis e rebuild:

```bash
cd /opt/hi-cleo

# 1. Trocar as URLs no .env (de sslip.io para o dominio real)
sed -i 's|https://hicleo\.147-15-55-124\.sslip\.io|https://hicleo.com.br|g' .env

# 2. Conferir
grep -E '^(SITE_URL|CHECKOUT_URL|CORS_ORIGIN|NEXT_PUBLIC_API_URL|NEXT_PUBLIC_SITE_URL)=' .env

# 3. REBUILD do frontend (NEXT_PUBLIC_* e build-time — nao basta restart)
NODE_OPTIONS="--max-old-space-size=3072" docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps frontend

# 4. Remover o bloco de fallback do Caddy (opcional, depois de validar)
#    sudo nano /etc/caddy/Caddyfile   (apagar o bloco hicleo.147-15-55-124.sslip.io)
#    sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

**Validar:**

```bash
curl -sI https://hicleo.com.br | head -1                    # 200
curl -sI https://www.hicleo.com.br | head -1                # 301 -> apex
curl -s https://hicleo.com.br/api/activation/plans | head -c 120
curl -sI https://147-15-55-124.sslip.io/health | head -1    # Affiliate intacto (200)
```

> ⚠️ **Esquecer o rebuild** é o erro clássico: o `NEXT_PUBLIC_API_URL` fica embutido no bundle, então
> o site continuaria chamando `sslip.io` mesmo com o `.env` correto.
