# Tarefas -- FIX-002

- **T-1** -- escopo: `frontend/lib/secretary-phone.ts` (novo) -- fronteira: produto -- cobre: CA-2 -- wave: 1
  (`secretaryPhone`, `secretaryPhoneDisplay`, `secretaryWhatsAppLink` — todos devolvem `null` sem env)
- **T-2** -- escopo: `frontend/lib/secretary-phone.test.ts` (novo) -- fronteira: teste -- cobre: CA-2, CA-4 -- wave: 1
  (13 testes: env vazio/ausente/curto/com máscara, 8 e 9 dígitos, com e sem DDI, link, null)
- **T-3** -- escopo: `frontend/app/ativacao/activation-content.tsx` + `info-badges.tsx` -- fronteira: produto -- cobre: CA-1, CA-3 -- wave: 2 (depende T-1)
  (remove as duas constantes hardcoded; bloco "Ajuda" omitido quando não há número)
- **T-4** -- escopo: `frontend/components/layout/page-shell.tsx` -- fronteira: produto -- cobre: CA-1 -- wave: 2
- **T-5** -- escopo: `frontend/components/landing/trial-section.tsx` -- fronteira: produto -- cobre: CA-1 -- wave: 2
  (`buildWhatsAppLink` devolve `""` sem número)
- **T-6** -- escopo: `frontend/app/termos/terms-content.tsx` -- fronteira: produto -- cobre: CA-1, CA-4 -- wave: 2
  (telefone do DPO vem do env; linha omitida sem número)
- **T-7** -- escopo: `backend/src/modules/onboarding/onboarding.port.ts` + `onboarding.repository.ts` -- fronteira: produto -- cobre: CA-5, CA-7 -- wave: 2
  (`findActivationCodeByUser`; `select({ code })` + `orderBy(desc(createdAt))`)
- **T-8** -- escopo: `backend/src/modules/onboarding/onboarding.service.ts` + teste -- fronteira: produto -- cobre: CA-5, CA-7 -- wave: 3 (depende T-7)
  (`connectUrl` com `?code=`; fake repo ganha `activationCode` configurável; asserção `/conectar?code=`)
- **T-9** -- escopo: `backend/src/modules/connection-monitor/connection-monitor.cron.ts` + `index.ts` -- fronteira: produto -- cobre: CA-6 -- wave: 3
  (`activationCodeRepo` opcional nas deps; link montado com o código)
- **T-10** -- escopo: deploy + validação -- fronteira: teste -- cobre: CA-1, CA-3 -- wave: 4 (depende T-1..T-9)
  (rebuild backend+frontend; conferir no bundle que o fallback falso tem 0 ocorrências)

## Checklist de execução

```bash
# 1. Helper + testes (T-1, T-2)
cd frontend && npx vitest run lib/secretary-phone.test.ts     # 13/13
npx tsc --noEmit                                              # exit 0

# 2. Telas (T-3..T-6)
grep -rn '48999999999\|5511999999999\|48) 99999' \
  frontend/app frontend/components frontend/lib frontend/services
#   esperado: só comentários / placeholder de input

# 3. Backend (T-7..T-9)
cd ../backend && npx vitest run src/modules/onboarding       # inclui /conectar?code=
npx vitest run                                                # 309/309

# 4. Deploy (T-10)
NODE_OPTIONS=--max-old-space-size=3072 docker compose -f docker-compose.prod.yml build backend frontend
docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend

# 5. Prova no bundle
docker exec hicleo-frontend sh -c \
  "grep -c 5548999999999 /app/.next/static/chunks/app/ativacao/page-*.js"   # 0
docker exec hicleo-frontend sh -c \
  "grep -o 558597914065 /app/.next/static/chunks/app/ativacao/page-*.js | head -1"
```

## Definição de pronto

- [x] `lib/secretary-phone.ts` com 3 funções e 13 testes
- [x] Nenhum telefone hardcoded em `frontend/app`, `components`, `lib`, `services`
- [x] Número exibido == número do link (`wa.me`)
- [x] Termos: telefone do DPO vem do env
- [x] `/conectar?code=` na mensagem final do onboarding
- [x] `/conectar?code=` na mensagem de "conexão caiu"
- [x] Fallback sem código não quebra
- [x] Bundle sem o fallback falso (0 ocorrências)
- [ ] **Pendente:** teste do cron `connection-monitor` (o link com código foi implementado, sem teste dedicado)
