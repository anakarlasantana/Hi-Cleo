# Tarefas -- FIX-003

- **T-1** -- escopo: `backend/src/modules/onboarding/onboarding.service.ts` -- fronteira: produto -- cobre: CA-1, CA-2 -- wave: 1
  (`PLACEHOLDER_RE` ancorada + `nomeUtilizavel()` exportada; rejeita rótulo, vazio e telefone)
- **T-2** -- escopo: `backend/src/modules/onboarding/nome-utilizavel.test.ts` (novo) -- fronteira: teste -- cobre: CA-1, CA-2 -- wave: 1
  (25 testes: 11 rótulos, vazio/null/undefined, 4 telefones, 5 nomes reais, "Nome de Jesus")
- **T-3** -- escopo: `onboarding.service.ts` (`handleIntroConfirmation`) -- fronteira: produto -- cobre: CA-3, CA-5 -- wave: 2 (depende T-1)
  (prioridade `pushName` → `nome_confirmado` → `nome`; sem nome utilizável pergunta em vez de confirmar)
- **T-4** -- escopo: `onboarding.service.ts` (`processMessage`) -- fronteira: produto -- cobre: CA-3 -- wave: 2
  (novo parâmetro `pushName`, repassado ao `handleIntroConfirmation`)
- **T-5** -- escopo: `backend/src/modules/queue/message.processor.ts` -- fronteira: produto -- cobre: CA-4 -- wave: 3 (depende T-4)
  (`handleSecretaryMessage` recebe `pushName`; repassa ao `processMessage`)
- **T-6** -- escopo: `onboarding.service.test.ts` -- fronteira: teste -- cobre: CA-3, CA-5 -- wave: 2
  (2 testes novos: pushName vence placeholder; sem nome → "como posso te chamar")
- **T-7** -- escopo: `message.processor.test.ts` + `message.processor.multi-intent.test.ts` -- fronteira: teste -- cobre: CA-6 -- wave: 3
  (garantir que o fluxo de CLIENTE segue inalterado) — **pendente de verificação explícita**
- **T-8** -- escopo: deploy + validação -- fronteira: teste -- cobre: CA-3 -- wave: 4 (depende T-1..T-6)
  (rebuild backend; simular mensagem com `pushName` e conferir que "Seu Nome" não aparece)

## Checklist de execução

```bash
# 1. Guarda + testes (T-1, T-2)
cd backend && npx vitest run src/modules/onboarding/nome-utilizavel.test.ts   # 25/25
npx tsc --noEmit                                                             # exit 0

# 2. Prioridade + plumbing (T-3..T-6)
npx vitest run src/modules/onboarding/onboarding.service.test.ts             # 22/22
npx vitest run                                                               # 309/309

# 3. Fluxo de cliente intacto (T-7)
npx vitest run src/modules/queue                                          # deve passar

# 4. Deploy (T-8)
NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build backend
docker compose -f docker-compose.prod.yml up -d --no-deps backend

# 5. Prova em produção — mensagem com pushName
docker exec hicleo-evolution-api node -e '...data:{messages:[{...,pushName:"Ana Karla"}]}...'
docker compose logs backend --since 2m | grep -c "Seu Nome"     # 0
```

## Definição de pronto

- [x] `nomeUtilizavel()` exportada com 25 testes
- [x] `pushName` chega ao `handleIntroConfirmation` (3 saltos de plumbing)
- [x] Prioridade WhatsApp → confirmado → ativação
- [x] Sem nome utilizável, pergunta em vez de confirmar placeholder
- [x] Suíte 309/309
- [x] Simulação em produção: "Seu Nome" ausente da resposta (0 ocorrências no log)
- [ ] **Pendente:** asserção explícita de que `pushName` chega ao `processMessage` num teste do
      `message.processor` (hoje garantido por tipos + simulação manual)
- [ ] **Pendente:** teste do fluxo de cliente com o novo parâmetro (T-7)
- [ ] **Descartado por decisão do usuário:** saneamento dos registros já gravados (a compra de teste
      será apagada)
