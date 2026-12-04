# Tarefas -- DEPLOY-004

- **T-1** -- escopo: `.env` no servidor -- fronteira: infra -- cobre: CA-1, CA-2 -- wave: 1
  (`cp .env.example .env`, preencher, `chmod 600`; `NODE_ENV=production`, URLs reais)
- **T-2** -- escopo: `.env` (bloco frontend) -- fronteira: infra -- cobre: CA-3 -- wave: 1
  (`NEXT_PUBLIC_API_URL=https://hicleo.com.br` — **sem** `/api`)
- **T-3** -- escopo: `.env` (bloco Evolution) -- fronteira: infra -- cobre: CA-4 -- wave: 1
  (`WEBHOOK_URL=http://backend:3001/webhooks/evolution` interno)
- **T-4** -- escopo: `.env` (bloco Redis) -- fronteira: infra -- cobre: CA-5 -- wave: 1
  (`REDIS_PASSWORD` forte, igual à do serviço `redis`)
- **T-5** -- escopo: `scripts/deploy.sh` -- fronteira: produto -- cobre: CA-7 -- wave: 1
  (guardas: `NODE_ENV`, `NEXT_PUBLIC_API_URL` https, `CORS_ORIGIN` https, perm 600)
- **T-6** -- escopo: validação pós-build -- fronteira: teste -- cobre: CA-3, CA-6, CA-8 -- wave: 2 (depende T-2)
  (grep no bundle por `hicleo.com.br` e por `localhost:3001`; `stat` e `check-ignore` do `.env`)

## Ordem de aplicação (no servidor)

```bash
cd /opt/hi-cleo   # ou onde o repo vive

# 1. Criar o .env de producao a partir do contrato
cp .env.example .env
chmod 600 .env
$EDITOR .env

# 2. Conferir os campos que mais quebram
grep -E '^NODE_ENV=' .env                            # production
grep -E '^NEXT_PUBLIC_API_URL=' .env                 # https://hicleo.com.br  (sem /api)
grep -E '^WEBHOOK_URL=' .env                         # http://backend:3001/webhooks/evolution
grep -cE '^REDIS_PASSWORD=..+' .env                  # >= 1

# 3. Build (NEXT_PUBLIC_* entra aqui, nao no runtime)
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f docker-compose.prod.yml build backend frontend migrate

# 4. Subir
docker compose -f docker-compose.prod.yml up -d

# 5. Provar que o bundle nao tem localhost
docker exec hicleo-frontend sh -c "grep -ro 'localhost:3001' /app/.next | head -3"   # vazio
docker exec hicleo-frontend sh -c "grep -ro 'hicleo.com.br' /app/.next | head -3"     # presente
```

## Trocar de domínio no futuro (procedimento)

```bash
# 1. Editar .env: NEXT_PUBLIC_API_URL e NEXT_PUBLIC_SITE_URL
# 2. REBUILD obrigatorio (sao build-time, nao runtime)
docker compose -f docker-compose.prod.yml build frontend
# 3. Recriar so o frontend
docker compose -f docker-compose.prod.yml up -d --no-deps frontend
# 4. Atualizar Caddyfile + webhook do Mercado Pago no painel
```

## Não fazer

- ❌ `NEXT_PUBLIC_API_URL=https://hicleo.com.br/api` → 404 duplo.
- ❌ `WEBHOOK_URL` público → `validateInternalOrigin` responde 403 e a Cleo fica muda.
- ❌ Redis sem senha → o serviço `redis` não sobe com `--requirepass` vazio.
- ❌ Mudar `NEXT_PUBLIC_*` só no `.env` e não rebuildar → o bundle continua com o valor antigo.
- ❌ `.env` com permissão 644 ou commitado.
