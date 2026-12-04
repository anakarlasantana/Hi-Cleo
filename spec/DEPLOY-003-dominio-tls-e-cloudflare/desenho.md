# Desenho — DEPLOY-003

## Estado do DNS (medido)

```
$ nslookup -type=NS hicleo.com.br
hicleo.com.br  nameserver = a.auto.dns.br.
hicleo.com.br  nameserver = b.auto.dns.br.      <- Registro.br, dominio registrado

$ getent hosts hicleo.com.br www.hicleo.com.br
(nada)                                          <- nenhum registro A

$ dig +short 147-15-55-124.sslip.io
147.15.55.124                                   <- Affiliate resolvendo
```

Conclusão: o domínio existe e está **vazio**. Apontar para a VPS é trabalho desta spec.

## Caminho escolhido: Registro.br → Cloudflare → VPS

```
Registro.br (registro)
   │  NS delegados para Cloudflare
   ▼
Cloudflare (DNS + proxy)
   │  hicleo.com.br      🟠 Proxy ON   → cache, DDoS, SSL
   │  www.hicleo.com.br  🟠 Proxy ON   → 301
   ▼
Caddy :443 (host)
   ├── /api/*      → 127.0.0.1:3101 (backend)   no-store
   ├── /webhooks/* → 127.0.0.1:3101 (backend)   no-store
   └── /*          → 127.0.0.1:3100 (frontend)

147-15-55-124.sslip.io ⚪ DNS Only → 127.0.0.1:3000 (Affiliate)
```

### Por que Cloudflare na frente (e por que o Affiliate fica fora)

| Ponto | Hi Cleo | Affiliate |
| :--- | :--- | :--- |
| Proxy laranja | ✅ **ON** — cache de assets, DDoS, esconde IP | ❌ **OFF** |
| Motivo | webhook MP valida **HMAC** (não IP) | Meta precisa do IP real (`/webhooks/instagram`, mídia 9004) |
| Benefício | alivia os **2 vCPU** (assets saem do cache) | preserva o comportamento atual |

> ⚠️ O `sslip.io` do Affiliate **não passa pelo Cloudflare**. É um domínio público de terceiro; o
> registro dele também deve ser `DNS Only` para garantir que a Meta veja `147.15.55.124`.

## Passo 1 — Delegar o DNS para o Cloudflare

No painel do Registro.br (`dominio → DNS → Alterar servidores`), trocar `a.auto.dns.br`/`b.auto.dns.br`
pelos nameservers que o Cloudflare fornecer (ex.: `xxx.ns.cloudflare.com`).

## Passo 2 — Registros no Cloudflare

| Tipo | Nome | Conteúdo | Proxy | TTL |
| :--- | :--- | :--- | :--- | :--- |
| A | `hicleo.com.br` (`@`) | `147.15.55.124` | 🟠 ON | Auto |
| A | `www` | `147.15.55.124` | 🟠 ON | Auto |

Configurações de borda:

- **SSL/TLS → Overview:** `Full (strict)` (o Caddy já tem certificado válido)
- **SSL/TLS → Edge Certificates → Always Use HTTPS:** ON
- **Rules → Cache Rules:** **bypass** em `hicleo.com.br/api/*` e `hicleo.com.br/webhooks/*`
  (respostas de pagamento e status **nunca** podem ser cacheadas)
- **Network → WebSockets:** ON (o SSE do QR Code passa por HTTP/1.1 long-lived)

## Passo 3 — Caddyfile (bloco novo)

Acrescentar ao `/etc/caddy/Caddyfile`, **sem tocar** no bloco do Affiliate:

```caddyfile
hicleo.com.br {
    encode zstd gzip

    # API e webhooks nunca cacheados; SSE do QR exige read timeout longo.
    @api path /api/* /webhooks/*
    handle @api {
        reverse_proxy 127.0.0.1:3101 {
            header_up X-Forwarded-For {remote_host}
            # SSE (/api/**/qrcode/status) nao pode ser bufferizado
            flush_interval -1
        }
        header Cache-Control "no-store"
    }

    handle {
        reverse_proxy 127.0.0.1:3100 {
            header_up X-Forwarded-For {remote_host}
        }
    }

    header {
        X-Frame-Options "SAMEORIGIN"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        -Server
    }

    log {
        output file /var/log/caddy/hicleo.log {
            roll_size 10MiB
            roll_keep 3
        }
        format console
    }
}

www.hicleo.com.br {
    redir https://hicleo.com.br{uri} permanent
}
```

> **`flush_interval -1`** é o equivalente do `proxy_buffering off` do nginx original. Sem isso, o
> stream do QR Code trava e a tela de "conectar WhatsApp" fica em branco — bug já documentado em
> `deploy-producao.md`.

## Passo 4 — Fallback antes da propagação

Para validar o deploy **hoje**, sem esperar DNS:

```caddyfile
hicleo.147-15-55-124.sslip.io {
    encode zstd gzip
    @api path /api/* /webhooks/*
    handle @api { reverse_proxy 127.0.0.1:3101 }
    handle     { reverse_proxy 127.0.0.1:3100 }
}
```

E no `.env`, temporariamente:

```env
NEXT_PUBLIC_API_URL=https://hicleo.147-15-55-124.sslip.io
NEXT_PUBLIC_SITE_URL=https://hicleo.147-15-55-124.sslip.io
```

Quando o DNS propagar, trocar para `https://hicleo.com.br` **e rebuildar o frontend** (DEPLOY-004
CA-5).

## Decisões e por quês

- **`Full (strict)` e não `Flexible`:** o Caddy já entrega TLS válido. `Flexible` criaria loop de
  redirect e derrubaria o HSTS.
- **Cache bypass em `/api/*`:** a resposta de `/api/payments/{id}/status` é consultada em polling;
  cachear entregaria status velho e o cliente veria "pendente" após pagar.
- **`header_up X-Forwarded-For {remote_host}`:** sem isso o backend vê o IP do Caddy (loopback) e o
  rate limit por IP vira global.
- **`www` como bloco separado:** o `redir` tem que acontecer antes do `handle`, senão o `www` cairia
  no proxy e serviria a página duplicada (ruim para SEO).
- **Não usar `handle_path`:** ele remove o prefixo, e o backend espera `/api/...` completo.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Propagação DNS levar horas | fallback `sslip.io` (CA-7) |
| Cloudflare cachear resposta de pagamento | cache rule bypass (passo 2) |
| SSE do QR travar atrás do Caddy | `flush_interval -1` (passo 3) |
| Proxy laranja no Affiliate quebrar a Meta | CA-2: `dig` deve devolver `147.15.55.124` |
| `caddy reload` derrubar o Affiliate | `caddy validate` + backup do Caddyfile |
| Rate limit global por IP errado | `X-Forwarded-For` + `trust proxy` (já em `index.ts:36`) |
| **Scanners varrendo o subdomínio** | ver abaixo — observado em produção em 02/12 |

## Achado de produção (02/12/2026) — scanners no fallback

Assim que o certificado TLS do fallback foi emitido (certificados vão para o **Certificate
Transparency log**, que é público), scanners começaram a varrer o host em **menos de 5 minutos**:

```
8 IPs distintos · paths tentados:
  /.env            /.env.production     /.git/HEAD          /.bash_history
  /.ssh/id_rsa     /.ssh/id_ed25519     /.npmrc             /.vscode/sftp.json
  /docker-compose.yml  /database.sql    /dump.sql           /backup.sql
  /secrets.json    /terraform.tfstate   /storage/logs/laravel.log
  /wp-admin/setup-config.php           /phpinfo.php        /actuator/heapdump
```

**Por que nada vazou:** todos os paths são servidos pelo frontend/backend, que são containers —
e eles ainda não estavam no ar (502). O Caddy **não serve arquivos do sistema de arquivos**, então
`/.env` e `/.git/HEAD` **não têm como** ser lidos: não há `file_server` no Caddyfile.

**Isso exige duas ações permanentes:**

1. **O `.env` nunca pode ficar acessível por HTTP.** Ele fica em `/opt/hi-cleo/.env`, fora de qualquer
   `root` servido. Não adicionar `file_server` nem `root` ao bloco do Hi Cleo — o proxy reverso é a
   única coisa que deve existir ali.
2. **HSTS + `nosniff` já estão no bloco.** Com o Cloudflare na frente (DEPLOY-003 passo 2), o WAF
   bloqueia a maior parte dessas assinaturas antes de chegar ao Caddy.

> ⚠️ **Nunca usar `caddy file-server` nem `root` apontando para o diretório do projeto.** Um
> `/.env` respondido com 200 entregaria tokens do Mercado Pago, `EVOLUTION_API_KEY` e `REDIS_PASSWORD`.
