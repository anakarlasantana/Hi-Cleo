# Tarefas -- DEPLOY-006

- **T-1** -- escopo: validação de infra -- fronteira: teste -- cobre: CA-9 -- wave: 1
  (`docker compose ps`, portas loopback, `free -h`, `dmesg | grep killed`)
- **T-2** -- escopo: validação de domínio -- fronteira: teste -- cobre: CA-1 -- wave: 1
  (`curl` apex/http/www + `dig` apex e sslip.io)
- **T-3** -- escopo: validação de API na mesma origem -- fronteira: teste -- cobre: CA-2, CA-3 -- wave: 2 (depende T-2)
  (`/api/activation/plans` 200; DevTools sem erro de CORS nem `/api/api/`)
- **T-4** -- escopo: pagamento PIX ponta a ponta -- fronteira: teste -- cobre: CA-4 -- wave: 3 (depende T-3)
  (PIX real mínimo → `activation_codes` com `code` e `used=false`)
- **T-5** -- escopo: pagamento cartão ponta a ponta -- fronteira: teste -- cobre: CA-4 -- wave: 3 (depende T-3)
  (cartão aprovado → order paga; prova da public key)
- **T-6** -- escopo: onboarding + QR -- fronteira: teste -- cobre: CA-5, CA-6 -- wave: 4 (depende T-4)
  (conversa de onboarding; `/conectar` com QR via SSE; scan; estado conectado)
- **T-7** -- escopo: resposta da Cleo -- fronteira: teste -- cobre: CA-7 -- wave: 5 (depende T-6)
  (mensagem de outro número → resposta automática)
- **T-8** -- escopo: convivência -- fronteira: teste -- cobre: CA-8, CA-9, CA-10 -- wave: 5
  (`/go` do Affiliate, `:3000`, `free -h`, grep de `localhost`/`ECONNREFUSED` no log)

## Checklist final (usar no dia do go-live)

```
[ ] T-1  docker compose ps: todos Up/healthy
[ ] T-1  ss -ltnp: 3100/3101 em 127.0.0.1 · 80/443 so no caddy
[ ] T-2  https://hicleo.com.br -> 200
[ ] T-2  http -> https · www -> 301
[ ] T-2  dig sslip.io -> 147.15.55.124 (DNS Only)
[ ] T-3  /api/activation/plans -> 200 com 3 planos
[ ] T-3  DevTools: zero erro de CORS, zero /api/api/
[ ] T-4  PIX real -> activation_codes.code criado
[ ] T-5  Cartao -> aprovado e order paga
[ ] T-6  QR aparece em /conectar e conecta
[ ] T-7  Cleo responde mensagem de outro numero
[ ] T-8  Affiliate: /go responde, :3000 de pe, systemd active
[ ] T-9  free -h: used < 6 GB · swap em uso ~0
[ ] T-10 log do backend: zero localhost / ECONNREFUSED
```

## Critério de liberação

**Só divulgar o link quando os 14 itens acima estiverem marcados.**

| Se falhar em | Consequência | Ação |
| :--- | :--- | :--- |
| T-1 a T-3 | site fora ou inacessível | corrigir; não divulgar |
| **T-4 / T-5** | **cliente paga e não recebe acesso** | **não divulgar** |
| T-6 | cliente não conecta o WhatsApp | não divulgar |
| T-7 | Cleo não atende | não divulgar |
| T-8 | Affiliate degradado | **rollback** |

## Pós-go-live (primeiras 48h)

```bash
# A cada venda: o codigo nasceu?
docker exec hicleo-app-db psql -U hicleo -d hicleo -c \
  "select count(*) filter (where used) as ativados, count(*) as total
   from activation_codes where created_at > now() - interval '48 hours';"

# Webhook do MP sem falhas
docker compose -f docker-compose.prod.yml logs backend | grep -ci 'mercadopago.*error'

# Affiliate continua saudavel
systemctl is-active affiliate-automation && curl -sf http://127.0.0.1:3000/health
```

## Rollback (se o Affiliate for afetado)

```bash
docker compose -f docker-compose.prod.yml down
sudo cp /etc/caddy/Caddyfile.bak.<carimbo> /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
systemctl is-active affiliate-automation
```
