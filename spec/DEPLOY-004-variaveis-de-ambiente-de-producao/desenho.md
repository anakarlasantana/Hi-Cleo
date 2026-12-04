# Desenho — DEPLOY-004

## O `.env` atual está em modo dev

```env
NODE_ENV=develop                                              <- nao e producao
WEBHOOK_URL=http://host.docker.internal:3001/webhooks/evolution  <- nao funciona em prod
CORS_ORIGIN=http://localhost:3000,http://localhost:3001        <- navegador bloqueia
REDIS_PASSWORD=                                                <- vazio, mas compose exige
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=                           <- vazio (DEPLOY-005)
```

Se subir assim, o navegador em `https://hicleo.com.br` recebe **CORS error** em toda chamada `/api`.

## Os dois campos que mais quebram (e por quê)

### `NEXT_PUBLIC_API_URL` — sem `/api`

```ts
// frontend/lib/api-client.ts
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
response = await fetch(`${API_URL}${endpoint}`)
```

```ts
// frontend/services/payment.service.ts
apiRequest("/api/payments", ...)          // <- o /api ja vem no endpoint
```

| Valor | URL final | Resultado |
| :--- | :--- | :--- |
| `https://hicleo.com.br` | `https://hicleo.com.br/api/payments` | ✅ |
| `https://hicleo.com.br/api` | `https://hicleo.com.br/api/api/payments` | ❌ **404** |

### `WEBHOOK_URL` — interno, nunca público

```ts
// backend/src/shared/middleware/security.ts
const DOCKER_INTERNAL_PREFIXES = ['172.', '10.', '192.168.', '127.0.0.1', '::1', '::ffff:172.']
if (!isInternal && env.NODE_ENV === 'production') {
  res.status(403).json({ error: 'Acesso negado: origem não autorizada' })
}
```

Aplicado em `app.use('/webhooks/evolution', validateInternalOrigin, webhookRouter)`.

| Valor | IP visto pelo backend | Resultado |
| :--- | :--- | :--- |
| `http://backend:3001/webhooks/evolution` | `172.x.x.x` | ✅ 200 |
| `https://hicleo.com.br/webhooks/evolution` | IP do Cloudflare | ❌ **403 — Cleo para** |

## `.env` de produção (template)

```env
# ===== Aplicacao =====
NODE_ENV=production
PORT=3001
TZ=America/Sao_Paulo

# ===== Banco (app) =====
DB_USER=hicleo
DB_PASSWORD=<senha forte>
DB_NAME=hicleo

# ===== Redis (BullMQ) =====
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=<senha forte>          # obrigatorio: compose usa --requirepass

# ===== URLs publicas =====
SITE_URL=https://hicleo.com.br
CHECKOUT_URL=https://hicleo.com.br/checkout
CORS_ORIGIN=https://hicleo.com.br,https://www.hicleo.com.br

# ===== Frontend (BUILD-TIME: exige rebuild ao mudar) =====
NEXT_PUBLIC_API_URL=https://hicleo.com.br          # SEM /api
NEXT_PUBLIC_SITE_URL=https://hicleo.com.br
NEXT_PUBLIC_SECRETARY_PHONE=558597914065
NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=<APP_USR-...>  # DEPLOY-005

# ===== Evolution / WhatsApp =====
EVOLUTION_API_URL=http://evolution-api:8080
EVOLUTION_API_KEY=<chave forte>
WEBHOOK_URL=http://backend:3001/webhooks/evolution  # INTERNO
EVOLUTION_WEBHOOK_SECRET=<segredo>                  # se preenchido, valida header
SECRETARY_PHONE=558597914065
MONITOR_INSTANCE=secretary
MONITOR_ADMIN_PHONE=558597914065

# ===== Banco da Evolution =====
EVOLUTION_DB_USER=hicleo
EVOLUTION_DB_PASSWORD=<senha forte>
EVOLUTION_DB_NAME=hicleo_evolution_db

# ===== IA =====
GEMINI_API_KEY=<chave>
GROQ_API_KEY=<chave>
DEEPSEEK_API_KEY=<chave>            # primario recomendado (limites-ia.md)

# ===== Mercado Pago =====
MERCADO_PAGO_ACCESS_TOKEN=<APP_USR-...>
MERCADO_PAGO_WEBHOOK_SECRET=<segredo>

# ===== Limites / crons =====
RATE_LIMIT_GLOBAL=200
RATE_LIMIT_PAYMENTS=5
LOG_LEVEL=warn
FOLLOWUP_CRON_SCHEDULE=0 * * * *
CONTACT_MONITOR_CRON_SCHEDULE=0 0 * * *
CANCELLATION_CRON_SCHEDULE=0 0 * * *
```

## Defaults hardcoded que precisam ser sobrescritos

```ts
// backend/src/shared/config/env.ts:88-89
CHECKOUT_URL: z.string().url().default('https://hicleo.com.br/checkout'),
SITE_URL:     z.string().url().default('https://hicleo.com.br'),
```

```ts
// backend/src/modules/trial/trial-prospection.cron.ts:8
const CHECKOUT_URL = env.CHECKOUT_URL || 'https://hicleo.com.br/checkout';
```

Os defaults **coincidem** com o domínio escolhido — mas depender disso é frágil: se o domínio mudar
(ou se rodar em sslip.io no fallback), a mensagem da Cleo manda o cliente para o lugar errado.
**Sempre definir explicitamente.**

## Guarda no `deploy.sh`

```bash
grep -q '^NODE_ENV=production' .env            || fail "NODE_ENV nao e production"
grep -qE '^NEXT_PUBLIC_API_URL=https://' .env  || fail "NEXT_PUBLIC_API_URL ausente/sem https"
grep -qE '^CORS_ORIGIN=https://' .env          || fail "CORS_ORIGIN sem dominio https"
[ "$(stat -c '%a' .env)" = "600" ]             || warn ".env deveria ser 600"
```

## Achado de produção (02/12/2026) — 3 variáveis são obrigatórias e derrubam o boot

O primeiro `up` com esses campos vazios colocou o backend em **crash loop**:

```
❌ Variáveis de ambiente inválidas:
{
  GEMINI_API_KEY: [ 'String must contain at least 1 character(s)' ],
  MERCADO_PAGO_ACCESS_TOKEN: [ 'String must contain at least 1 character(s)' ],
  MERCADO_PAGO_WEBHOOK_SECRET: [ 'String must contain at least 1 character(s)' ]
}
```

No `env.ts` elas são `z.string().min(1)` — **não têm default nem `.optional()`**:

```ts
GEMINI_API_KEY:            z.string().min(1),   // linha 12
MERCADO_PAGO_ACCESS_TOKEN: z.string().min(1),   // linha 84
MERCADO_PAGO_WEBHOOK_SECRET: z.string().min(1), // linha 85
```

Já `EVOLUTION_API_KEY` (linha 29) também é `.min(1)`. O `.env.example` lista as chaves mas
**não sinaliza quais são bloqueantes**, e o `deploy.sh` não as valida — o sintoma só aparece no log
do container, em loop de restart.

**Consequência prática:** um deploy "cego" (copiar o exemplo e subir) falha em loop. Para validar a
aplicação antes de ter as credenciais reais, use um placeholder explícito:

```env
GEMINI_API_KEY=PLACEHOLDER-trocar-em-DEPLOY-005
MERCADO_PAGO_ACCESS_TOKEN=PLACEHOLDER-trocar-em-DEPLOY-005
MERCADO_PAGO_WEBHOOK_SECRET=PLACEHOLDER-trocar-em-DEPLOY-005
```

> ⚠️ **Isso destrava a validação de infra, não a venda.** Com `GEMINI_API_KEY` de placeholder a Cleo
> não responde e o checkout não processa. O DEPLOY-005 **shall** substituir os três antes do go-live
> (DEPLOY-006 CA-4 e CA-7 falham enquanto forem placeholders).

**Melhoria sugerida no `deploy.sh`:** validar presença e rejeitar valores começando com `PLACEHOLDER`
quando `NODE_ENV=production` e a intenção for go-live (`FORCE_BUILD` já existe como escape).

## Achado de produção (02/12/2026) — `LOG_LEVEL=warn` cega o diagnóstico do fluxo

Durante a validação do bug do webhook, os logs `info` estavam **todos suprimidos**:

```env
LOG_LEVEL=warn     # recomendado por esta spec até aqui
```

Com isso, **nenhuma** destas linhas aparecia em `docker compose logs backend`:

```
{"module":"webhook","phone":"5585*******47","msg":"mensagem recebida"}
{"module":"queue","jobId":"...","msg":"job enfileirado"}
{"module":"processor","durationMs":708,"msg":"mensagem processada com sucesso"}
{"module":"worker","jobId":"...","msg":"job concluído"}
```

**Consequência:** conclui-se que "a mensagem não chega", quando na verdade ela chega e é processada.
O único sinal visível era `level:50` (error) — e o caminho feliz **não gera nenhum**.

### Regra revisada

| Momento | `LOG_LEVEL` | Por quê |
| :--- | :--- | :--- |
| **Go-live / primeiros clientes** | **`info`** | é o único jeito de provar mensagem → job → resposta |
| Produção estável (já validado) | `warn` | menos volume — **desde que exista `logrotate`** |
| Investigação pontual | `info` | recriar o backend (seguro: `secretary` volta sozinha) |

> ⚠️ O `LOG_LEVEL` é lido **no boot** (`env.ts`) — não muda em runtime. Editar `.env` e
> `up -d --no-deps backend`. Validado em 02/12: recriar o backend **não derruba** a `secretary`
> (voltou a `open` sem QR).

**Custo do `info`:** o log cresce mais rápido. Por isso `LOG_LEVEL=info` anda junto de rotação —
sem `logrotate`, `warn` é a única opção sustentável. Ver DT-006 no repo do Affiliate.

## Decisões e por quês

- **Dois hosts em `CORS_ORIGIN`:** `www` antes do 301 faz chamadas de mesma origem relativa; incluir
  os dois elimina a janela de erro durante o redirect.
- **`EVOLUTION_WEBHOOK_SECRET` opcional, mas recomendado:** se definido, precisa estar igual nos
  headers da instância na Evolution — senão **todos** os webhooks respondem 401 (documentado em
  `.env.example`).
- **`DEEPSEEK_API_KEY` como primário:** `docs/tecnico/limites-ia.md` mostra 30 chamadas simultâneas
  sem rate limit, contra 15 RPM do Gemini free. É o que sustenta ~10 donos de graça.
- **`LOG_LEVEL=warn`:** em produção, `info` gera volume de log que enche o disco do beta.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `NEXT_PUBLIC_API_URL` com `/api` | CA-3 (grep no bundle) |
| `WEBHOOK_URL` público → 403 e Cleo muda | CA-4 + regra transversal |
| Redis sem senha → compose não sobe | CA-5 |
| Trocar domínio e esquecer rebuild | CA-3 + nota em negrito aqui |
| `.env` commitado por acidente | CA-8 (`check-ignore` + `chmod 600`) |
| Defaults hardcoded mascararem erro | definir sempre `SITE_URL`/`CHECKOUT_URL` |
