# Tarefas -- FIX-001

- **T-1** -- escopo: `backend/src/modules/activation/activation.repository.ts` -- fronteira: produto -- cobre: CA-1, CA-2 -- wave: 1
  (`toActivationCode()` privado; substituir os 4 `as unknown as ActivationCode`; mapear `paymentId`→`payment_id`,
  `userId`→`user_id`, `userEmail`→`user_email`, `usedBy`→`used_by`, `activatedAt`→`activated_at`,
  `expiresAt`/`createdAt`→ISO string)
- **T-2** -- escopo: `backend/src/modules/activation/activation.controller.ts` -- fronteira: produto -- cobre: CA-3, CA-4, CA-5 -- wave: 2 (depende T-1)
  (remover o `if (activationCode.used) return 400` do `GET /qrcode/:code`; manter 404/403 de ownership,
  assinatura e limite de plano)
- **T-3** -- escopo: `frontend/app/conectar/conectar-content.tsx` -- fronteira: produto -- cobre: CA-6 -- wave: 1
  (`useQRConnection(hasAcceptedTerms ? activationCode : null)` — `slotsError` deixa de zerar o código)
- **T-4** -- escopo: `backend/src/modules/activation/activation.repository.test.ts` (novo) -- fronteira: teste -- cobre: CA-1, CA-2 -- wave: 1
  (5 testes: `user_id` não é undefined, mapa completo, `findValidCode`, `findByUserId`, nulos explícitos)
- **T-5** -- escopo: `backend/src/modules/activation/activation.controller.test.ts` -- fronteira: teste -- cobre: CA-3 -- wave: 2
  (inverter o teste "reject already used" para "gera o QR mesmo com código já usado")
- **T-6** -- escopo: deploy + validação em produção -- fronteira: teste -- cobre: CA-7, CA-8 -- wave: 3 (depende T-1..T-5)
  (rebuild backend+frontend; `curl /api/activation/qrcode/<codigo usado>` → 200 com base64; suíte 282 verde)

## Checklist de execução

```bash
# 1. Mapeamento (T-1) + testes (T-4)
cd backend && npx vitest run src/modules/activation/activation.repository.test.ts   # 5/5
npx tsc --noEmit                                                                    # exit 0

# 2. Controller (T-2) + teste invertido (T-5)
npx vitest run src/modules/activation/activation.controller.test.ts
npx vitest run                                                                      # 282/282

# 3. Frontend (T-3)
cd frontend && npx tsc --noEmit

# 4. Deploy (T-6)
NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build backend frontend
docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend

# 5. Prova em produção — o teste que falhava antes
curl -s https://hicleo.147-15-55-124.sslip.io/api/activation/qrcode/ATIVAR-NW7G | head -c 120
#   antes: {"error":"Este código de ativação já foi utilizado..."}  400
#   depois: {"qr":"data:image/png;base64,...","expiresIn":45,...}   200

curl -s https://hicleo.147-15-55-124.sslip.io/api/activation/slots/ATIVAR-NW7G
#   antes: {"error":"Código inválido"}  404
#   depois: {"total":1,"used":0,"remaining":1}  200
```

## Definição de pronto

- [ ] `grep -c 'as unknown as ActivationCode' activation.repository.ts` → **0**
- [ ] `findCodeByValue` devolve `user_id` (teste)
- [ ] `/qrcode/<código usado>` → **200** com QR em base64
- [ ] `/slots/<código usado>` → **200**
- [ ] `/qrcode/<código de user inativo>` → **403** (guarda preservada)
- [ ] Frontend não trava em "Gerando QR Code..." quando `slots` falha
- [ ] Suíte **282/282** verde
