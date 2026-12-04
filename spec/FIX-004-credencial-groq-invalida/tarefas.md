# Tarefas -- FIX-004

- **T-1** -- escopo: `backend/src/index.ts` (`GET /health`) -- fronteira: produto -- cobre: CA-2 -- wave: 1
  (bloco `ai: { gemini, groq, deepseek }` por presença de chave; sem chamada de rede; sem expor valor)
- **T-2** -- escopo: `/etc/caddy/Caddyfile` (servidor) -- fronteira: infra -- cobre: CA-2 -- wave: 1
  (`/health` adicionado ao matcher `@api`; `caddy validate` antes do `reload`)
- **T-3** -- escopo: `backend/src/modules/ai/adapters/ai-fallback.adapter.ts` -- fronteira: produto -- cobre: CA-3 -- wave: 2
  (logar `provider` + `status` em `warn`; não repetir o corpo inteiro do erro a cada tentativa)
- **T-4** -- escopo: `.env.example` -- fronteira: doc -- cobre: CA-4 -- wave: 1
  (documentar que chave inválida **não** impede o boot; como verificar cada provider)
- **T-5** -- escopo: `spec/FIX-004/requisito.md` CA-5 -- fronteira: doc -- cobre: CA-5 -- wave: 1
  (comando de verificação da chave do Groq)
- **T-6** -- escopo: verificação operacional -- fronteira: teste -- cobre: CA-1, CA-2, CA-5 -- wave: 3 (depende T-1, T-2)
  (`curl /health` público; `node -e fetch(...)` em cada provider)

## Checklist de execução

```bash
# 1. Health (T-1)
grep -n 'ai: {' backend/src/index.ts
cd backend && npx tsc --noEmit && npx vitest run          # 309/309

# 2. Caddy (T-2) — no servidor
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%H%M%S)
sudo sed -i 's|@api path /api/\* /webhooks/\*|@api path /api/* /webhooks/* /health|g' /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile       # "Valid configuration"
sudo systemctl reload caddy                              # reload, NUNCA restart

# 3. Prova (T-6)
curl -s https://hicleo.147-15-55-124.sslip.io/health | python3 -m json.tool | grep -A4 '"ai"'
curl -s -o /dev/null -w '%{http_code}\n' https://147-15-55-124.sslip.io/health   # affiliate intacto

# 4. Verificar cada provider (CA-5)
docker exec hicleo-backend node -e \
 'fetch("https://api.groq.com/openai/v1/models",{headers:{Authorization:"Bearer "+process.env.GROQ_API_KEY}}).then(r=>console.log("groq:",r.status))'
docker exec hicleo-backend node -e \
 'fetch("https://generativelanguage.googleapis.com/v1beta/models?key="+process.env.GEMINI_API_KEY).then(r=>console.log("gemini:",r.status))'
```

## Definição de pronto

- [x] `/health` devolve `ai` com os 3 providers
- [x] `/health` alcançável publicamente (Caddy)
- [x] Nenhum valor de chave na resposta
- [x] Sem chamada de rede no health
- [x] Affiliate intacto após o reload do Caddy
- [x] `requisito.md` com o comando de verificação da chave
- [ ] **Ação do operador:** gerar chave válida em `console.groq.com/keys` (hoje **401**)
- [ ] **Pendente:** T-3 (reduzir o ruído do log de falha do provider) — o `warn` existe, mas ainda
      despeja o stack inteiro a cada tentativa
- [ ] **Pendente:** T-4 (`.env.example` — o aviso de que chave inválida não bloqueia o boot)
- [ ] **Dívida registrada:** `configured` ≠ `working`; detectar 401 exigiria cachear o último
      resultado real de cada provider
