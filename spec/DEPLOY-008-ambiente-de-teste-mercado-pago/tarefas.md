# Tarefas -- DEPLOY-008

- **T-1** ✅ -- escopo: `scripts/trocar-mp.sh` (novo) -- fronteira: produto -- cobre: CA-1, CA-2, CA-3, CA-6 -- wave: 1
  (`status`/`sandbox`/`production`; backup `.env.creds.*`; troca das 3 juntas; `--force` para sandbox com NODE_ENV=production)
- **T-2** ✅ -- escopo: `.gitignore` -- fronteira: infra -- cobre: CA-1 -- wave: 1
  (garantir que `.env.mp.*` e `.env.creds.*` são ignorados)
- **T-3** ✅ -- escopo: `docs/tecnico/credenciais-teste-mercadopago.md` -- fronteira: doc -- cobre: CA-7 -- wave: 1
  (contas de teste reais: seller/buyer/comprador2; explicação do `bin_not_found`)
- **T-4** ✅ -- escopo: `test/scripts/trocar-mp.test.sh` (novo) -- fronteira: teste -- cobre: CA-1, CA-2, CA-6 -- wave: 1
  (backup criado; 3 variáveis trocadas; recusa sandbox sem --force; `.env` ausente)
- **T-5** ⏳ -- escopo: validação de cartão aprovado -- fronteira: teste -- cobre: CA-4 -- wave: 2 (depende T-1)
  (sandbox + `5480 8328 0103 3311` + titular `APRO` + email `@testuser.com` → `processed`)
- **T-6** ⏳ -- escopo: validação de cartão recusado -- fronteira: teste -- cobre: CA-5 -- wave: 2 (depende T-1)
  (titular `OTHE` → `rejected`, sem `activation_code`)
- **T-7** ⏳ -- escopo: retorno para produção -- fronteira: teste -- cobre: CA-8 -- wave: 3 (depende T-5, T-6)
  (`production`; rebuild; `GET /users/me` → user_id de produção)
- **T-8** ⏳ -- escopo: `.env.mp.sandbox` e `.env.mp.production` (locais, gitignored) -- fronteira: infra -- cobre: CA-2 -- wave: 1
  (criar a partir de `docs/tecnico/credenciais-teste-mercadopago.md`; não versionar)

## Checklist de execução

```bash
# 1. Preparar os arquivos de credencial (local, nunca no git)
cp .env .env.mp.production
$EDITOR .env.mp.sandbox      # token + secret + public key DE TESTE

# 2. Conferir o ambiente atual
bash scripts/trocar-mp.sh status

# 3. Ir para sandbox
bash scripts/trocar-mp.sh sandbox
NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend

# 4. Testar cartão APROVADO
#    https://hicleo.147-15-55-124.sslip.io/checkout
#    e-mail: test_user_783861631073709485@testuser.com  (buyer)
#    cartão: 5480 8328 0103 3311 | 11/30 | CVV 123
#    titular: APRO | CPF 123.456.789-09

# 5. Testar cartão RECUSADO
#    mesmo cartão, titular: OTHE  -> deve dar rejected e NÃO gerar código

# 6. Voltar para produção
bash scripts/trocar-mp.sh production
NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend

# 7. Provar que voltou (CA-8)
docker exec hicleo-backend node -e \
  'fetch("https://api.mercadopago.com/users/me",{headers:{Authorization:"Bearer "+process.env.MERCADO_PAGO_ACCESS_TOKEN}}).then(r=>r.json()).then(j=>console.log("user_id:",j.id))'
#    esperado: 3464172051 (produção)
```

## Definição de pronto

- [ ] `trocar-mp.sh status` mostra o ambiente corretamente
- [ ] Backup `.env.creds.*` é criado antes de cada troca
- [ ] As 3 variáveis mudam juntas
- [ ] Cartão `APRO` em sandbox → **processed**
- [ ] Cartão `OTHE` em sandbox → **rejected**, sem `activation_code`
- [ ] Volta para produção com `user_id 3464172051`
- [ ] `.env.mp.*` e `.env.creds.*` **fora** do git
- [ ] `docs/tecnico/credenciais-teste-mercadopago.md` com as contas reais

## Rodar o teste do script

```bash
bash test/scripts/trocar-mp.test.sh     # 10/10, roda em diretorio temporario
```

Nao toca no `.env` real: o script respeita `ENV_FILE`, e backup + `.env.mp.*`
ficam ao lado dele.
