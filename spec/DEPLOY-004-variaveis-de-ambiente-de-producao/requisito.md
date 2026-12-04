---
id: DEPLOY-004
titulo: Variaveis de ambiente de producao
persona: operadora
prioridade: CRITICA
origem: "02/12/2026 o .env da raiz esta em modo dev: NODE_ENV=develop, CORS_ORIGIN=http://localhost:3000,http://localhost:3001, WEBHOOK_URL=http://host.docker.internal:3001/webhooks/evolution. Redis sem senha (REDIS_PASSWORD vazio). O backend tem default hardcoded 'https://hicleo.com.br' em env.ts:88-89 e no trial cron (fallback), e NEXT_PUBLIC_* e inlinado no build — trocar dominio depois exige rebuild."
estado: corrigido
legacy: true
---

## História

Como operadora, quero um **`.env` de produção completo e sem resquício de dev**, para o checkout, o
webhook e o QR Code funcionarem de ponta a ponta no domínio real — e para ninguém descobrir depois
que o site estava chamando `localhost`.

## Regras de negócio

- **`NODE_ENV=production` é obrigatório.** Sem ele, `validateInternalOrigin` não bloqueia nada e as
  proteções de produção ficam inertes.
- **`NEXT_PUBLIC_API_URL` é SEM `/api`.** Os `services/` já chamam `apiRequest("/api/payments")`; com
  sufixo viraria `/api/api/payments` → **404**. Valor correto: `https://hicleo.com.br`.
- **`WEBHOOK_URL` é INTERNO.** `validateInternalOrigin` (`security.ts:63-77`) responde **403** para
  origem fora de `172.*/10.*/192.168.*/127.0.0.1`. Valor correto:
  `http://backend:3001/webhooks/evolution` (não o domínio público).
- **`CORS_ORIGIN` precisa dos dois hosts**, sem barra final: `https://hicleo.com.br,https://www.hicleo.com.br`.
  Ainda que a API esteja no apex (sem CORS no caminho feliz), chamadas de `www` antes do 301 contam.
- **`REDIS_PASSWORD` não pode ficar vazio.** O compose de produção sobe o Redis com `--requirepass`
  e `maxmemory-policy noeviction` (BullMQ não pode perder jobs).
- **`NEXT_PUBLIC_*` é inlinado no build.** Trocar domínio depois = **rebuild do frontend**. Não é
  variável de runtime.
- **Defaults hardcoded do backend precisam ser sobrescritos.** `env.ts:88-89` cai em
  `https://hicleo.com.br` se `SITE_URL`/`CHECKOUT_URL` faltarem — e o cron de trial também.
- **Nenhum segredo entra no git.** `.env` é `chmod 600` e está no `.gitignore`.

## Critérios de aceite

- **CA-1** — O `.env` de produção shall ter `NODE_ENV=production`.
  prova: `unit:grep -n '^NODE_ENV=' .env` (no servidor)
- **CA-2** — `SITE_URL`, `CHECKOUT_URL` e `CORS_ORIGIN` shall usar `https://hicleo.com.br` (e `www`),
  sobrescrevendo os defaults de `env.ts:88-89`, sem barra final.
  prova: `manual:grep -E '^(SITE_URL|CHECKOUT_URL|CORS_ORIGIN)=' .env`
- **CA-3** — `NEXT_PUBLIC_API_URL` shall ser exatamente `https://hicleo.com.br` (**sem** `/api`), e
  o valor shall estar **embutido no bundle** após o build.
  prova: `manual:docker exec hicleo-frontend sh -c "grep -ro 'hicleo.com.br' /app/.next | head -1"`
- **CA-4** — `WEBHOOK_URL` shall ser `http://backend:3001/webhooks/evolution` (hostname interno),
  nunca o domínio público.
  prova: `manual:grep -n '^WEBHOOK_URL=' .env`
- **CA-5** — `REDIS_PASSWORD` shall ser não-vazio e idêntico ao usado pelo serviço `redis`.
  prova: `manual:grep -c '^REDIS_PASSWORD=..*' .env`
- **CA-6** — O bundle de produção shall **não** conter `localhost` nem `host.docker.internal`
  em nenhuma referência de API.
  prova: `manual:docker exec hicleo-frontend sh -c "grep -ro 'localhost:3001' .next | head -3"`
- **CA-7** — O `scripts/deploy.sh` shall **reprovar** (não apenas avisar) quando `NEXT_PUBLIC_API_URL`
  não for `https://` ou `CORS_ORIGIN` não começar com `https://`. Hoje o script emite `⚠️` e segue
  (`deploy.sh:44-45`) — o aviso não impede um deploy com `localhost` no bundle.
  prova: `unit:grep -n 'NEXT_PUBLIC_API_URL=https\|CORS_ORIGIN=https' scripts/deploy.sh` — deve usar `fail`, não `echo`
- **CA-8** — O `.env` no servidor shall ter permissão `600` e não estar versionado.
  prova: `manual:stat -c '%a' .env && git check-ignore .env`
- **CA-9** — `GEMINI_API_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` e
  `EVOLUTION_API_KEY` shall estar preenchidas (são `z.string().min(1)` em `env.ts` — sem default).
  Vazio = backend em **crash loop**. Enquanto houver valor começando com `PLACEHOLDER`, o ambiente
  serve para validar infra, **não para vender**.
  prova: `manual:grep -cE '^(GEMINI_API_KEY|MERCADO_PAGO_ACCESS_TOKEN|MERCADO_PAGO_WEBHOOK_SECRET|EVOLUTION_API_KEY)=..+' .env` (4)
- **CA-10** — `LOG_LEVEL` shall ser **`info`** enquanto o go-live não estiver validado; sem `info` as
  linhas `mensagem recebida` / `mensagem processada com sucesso` não aparecem e o fluxo de mensagens
  fica **invisível** (aconteceu em 02/12: concluiu-se errado que a mensagem não chegava).
  prova: `manual:grep -E '^LOG_LEVEL=' .env && docker compose logs backend | grep -c 'mensagem recebida'`

## Não-objetivos

- Não gera tokens nem chaves (Mercado Pago e WhatsApp são DEPLOY-005).
- Não muda DNS nem TLS (DEPLOY-003).
- Não altera limites de memória (DEPLOY-002).
- Não cria `.env` de dev — o de desenvolvimento continua funcionando como está.
- Não implementa rotação de segredos.
