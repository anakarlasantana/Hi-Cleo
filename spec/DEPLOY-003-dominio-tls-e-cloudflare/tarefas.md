# Tarefas -- DEPLOY-003

- **T-1** -- escopo: Registro.br (painel) -- fronteira: infra -- cobre: CA-1 -- wave: 1
  (delegar NS para o Cloudflare; aguardar propagação)
- **T-2** -- escopo: Cloudflare (painel) -- fronteira: infra -- cobre: CA-1, CA-2 -- wave: 1
  (`A @` e `A www` proxy ON; `sslip.io` DNS Only; SSL Full strict; Always HTTPS; cache bypass em `/api/*`)
- **T-3** -- escopo: `/etc/caddy/Caddyfile` -- fronteira: infra -- cobre: CA-3, CA-8 -- wave: 2
  (bloco `hicleo.com.br` com `handle /api/*`, `flush_interval -1`, HSTS, log próprio; bloco do Affiliate intocado)
- **T-4** -- escopo: `/etc/caddy/Caddyfile` -- fronteira: infra -- cobre: CA-4 -- wave: 2
  (bloco `www.hicleo.com.br` com `redir ... permanent`)
- **T-5** -- escopo: `/etc/caddy/Caddyfile` -- fronteira: infra -- cobre: CA-7 -- wave: 2
  (bloco de fallback `hicleo.147-15-55-124.sslip.io` para validar antes da propagação)
- **T-6** -- escopo: validação -- fronteira: teste -- cobre: CA-5, CA-6 -- wave: 3 (depende T-3, T-4)
  (certificado LE, redirect 80→443, HSTS)

## Sequência segura de aplicação

```bash
# 1. Backup ANTES de tudo (o Affiliate depende deste arquivo)
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%F-%H%M)

# 2. Editar e validar SEM aplicar
sudo nano /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile

# 3. Aplicar sem downtime perceptível
sudo systemctl reload caddy     # reload, nunca restart

# 4. O Affiliate continua igual?
curl -sI https://147-15-55-124.sslip.io/health | head -1
dig +short 147-15-55-124.sslip.io        # deve ser 147.15.55.124

# 5. Hi Cleo (fallback primeiro, dominio depois)
curl -sf https://hicleo.147-15-55-124.sslip.io/api/activation/plans | head -c 200
curl -sI https://hicleo.com.br | head -1
curl -sI https://www.hicleo.com.br | head -1
```

## Rollback

```bash
sudo cp /etc/caddy/Caddyfile.bak.<carimbo> /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

## Validações finais (copiar e colar)

```bash
# CA-1 — apex e www apontando (IP da Cloudflare, nao da VPS)
dig +short hicleo.com.br
dig +short www.hicleo.com.br

# CA-2 — Affiliate em DNS Only (deve ser exatamente 147.15.55.124)
dig +short 147-15-55-124.sslip.io

# CA-4 — www redireciona 301
curl -sI https://www.hicleo.com.br | head -1

# CA-5 / CA-6 — TLS valido e http->https
curl -sI https://hicleo.com.br | grep -iE 'strict-transport|^HTTP'
curl -sI http://hicleo.com.br | head -1

# CA-7 — fallback funcionando
curl -sf https://hicleo.147-15-55-124.sslip.io/api/activation/plans >/dev/null && echo "fallback OK"

# CA-8 — Affiliate intacto
curl -sI https://147-15-55-124.sslip.io/health | head -1
```

## Não fazer

- ❌ `systemctl restart caddy` — derruba todas as conexões (Affiliate incluso). Use `reload`.
- ❌ Ligar proxy laranja no `sslip.io` — quebra webhook/mídia da Meta.
- ❌ SSL `Flexible` no Cloudflare — loop de redirect com o Caddy.
- ❌ Cachear `/api/*` — o polling de status entregaria estado velho.
