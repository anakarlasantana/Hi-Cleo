# Tarefas -- DEPLOY-005

- **T-1** -- escopo: painel Mercado Pago + `.env` -- fronteira: infra -- cobre: CA-1, CA-2 -- wave: 1
  (copiar Public Key / Access Token / Secret **de produção** para o `.env`)
- **T-2** -- escopo: build do frontend -- fronteira: produto -- cobre: CA-1 -- wave: 2 (depende T-1)
  (`NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` é build-time → rebuild obrigatório)
- **T-3** -- escopo: painel Mercado Pago (Webhooks) -- fronteira: infra -- cobre: CA-3 -- wave: 3 (depende T-4)
  (`https://hicleo.com.br/webhooks/mercadopago`, evento payment; copiar secret)
- **T-4** -- escopo: `docker compose up -d` -- fronteira: infra -- cobre: CA-6 -- wave: 2 (depende T-2)
  (subir; `ensureEvolutionInstance` cria/re-sincroniza `secretary` sozinho)
- **T-5** -- escopo: teste PIX ponta a ponta -- fronteira: teste -- cobre: CA-4 -- wave: 4 (depende T-3)
  (pagamento mínimo → conferir `activation_codes`)
- **T-6** -- escopo: teste cartão ponta a ponta -- fronteira: teste -- cobre: CA-5 -- wave: 4 (depende T-3)
  (prova da public key + `createCardToken`)
- **T-7** -- escopo: `/conectar` + chip -- fronteira: teste -- cobre: CA-6, CA-7 -- wave: 5 (depende T-4)
  (escanear QR; mandar mensagem; conferir webhook no log)
- **T-8** -- escopo: log do backend -- fronteira: teste -- cobre: CA-8 -- wave: 5
  (conferir zero 401; `EVOLUTION_WEBHOOK_SECRET` consistente)

## Checklist (copiar e colar)

```bash
# --- T-1: credenciais (painel MP) ---
grep -E '^MERCADO_PAGO_ACCESS_TOKEN=APP_USR-' .env     # producao
grep -E '^MERCADO_PAGO_WEBHOOK_SECRET=.+' .env
grep -E '^NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY=APP_USR-' .env

# --- T-2: rebuild (a public key entra no bundle) ---
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps frontend

# --- T-4: a instancia secretary nasceu? ---
docker compose -f docker-compose.prod.yml logs backend | grep -iE 'evolution-setup|instance'

# --- T-3: registrar webhook no painel MP (manual) ---
#   URL : https://hicleo.com.br/webhooks/mercadopago
#   Evento: payment

# --- T-5: PIX de teste -> codigo nasceu? ---
docker exec hicleo-app-db psql -U hicleo -d hicleo \
  -c "select code, used, created_at from activation_codes order by created_at desc limit 3;"

# --- T-7: a Cleo esta conectada? ---
curl -s -H "apikey: $EVOLUTION_API_KEY" \
  http://127.0.0.1:8080/instance/fetchInstances | head -c 500
#   esperado: state = "open" para a instancia secretary

docker compose -f docker-compose.prod.yml logs backend | grep -i webhook

# --- T-8: nenhum 401 ---
docker compose -f docker-compose.prod.yml logs backend | grep -c '401'   # 0
```

## Teste de pagamento (valores mínimos)

| Método | Como testar | O que observar |
| :--- | :--- | :--- |
| PIX | checkout → PIX → pagar o QR no app do banco | webhook chega → `activation_code` nasce |
| Cartão | checkout → cartão → cartão de teste aprovado | `createCardToken` OK → order aprovada |

> Em produção, o cartão de teste é um pagamento **real e cobrado**. Para validar o fluxo sem cobrar,
> usar o painel MP em modo de teste **antes** de trocar as credenciais, ou fazer um pagamento de
> valor mínimo e estornar pelo próprio painel.

## Não fazer

- ❌ Usar credencial `TEST-` em produção (CA-2 exige `APP_USR-`).
- ❌ Registrar o webhook **antes** do `up` (a URL precisa responder; senão vira fila de falhas).
- ❌ Expor `/webhooks/evolution` pelo Cloudflare (403 garantido — `validateInternalOrigin`).
- ❌ Criar a instância `secretary` manualmente (o boot já faz, e recriar pode duplicar webhook).
- ❌ Preencher `EVOLUTION_WEBHOOK_SECRET` sem replicar nos headers da instância (401 em tudo).
