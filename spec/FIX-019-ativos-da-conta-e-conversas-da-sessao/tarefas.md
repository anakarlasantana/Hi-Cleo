# Tarefas -- FIX-019

- **T-1** -- escopo: `backend/src/shared/utils/conta.ts` (novo) -- fronteira: produto -- cobre: base -- wave: 1
  (`contaDe(user)` puro: `owner_user_id ?? id`; comentario explicando Solo x Equipe)
- **T-2** -- escopo: `backend/src/shared/utils/conta.test.ts` (novo) -- fronteira: teste -- cobre: base -- wave: 1
  (dono Solo -> id; colaborador -> owner_user_id; `owner_user_id` nulo -> id)
- **T-3** -- escopo: `backend/src/modules/queue/message.processor.ts` -- fronteira: produto -- cobre: CA-1, CA-2 -- wave: 2 (depende T-1)
  (`getBusiness(contaDe(user))`; lead `materials` da conta nos dois pontos -- cadastro e listagem)
- **T-4** -- escopo: `backend/src/modules/invites/invites.service.ts` -- fronteira: produto -- cobre: CA-3 -- wave: 2
  (remover o `createBusiness` do colaborador; ajustar o retorno e o comentario do porque)
- **T-5** -- escopo: `backend/src/modules/plans/plans.repository.ts` -- fronteira: produto -- cobre: CA-4, CA-6 -- wave: 3 (depende T-1)
  (`countActiveUsers` e `disconnectExcessUsers` contando as sessoes da conta)
- **T-6** -- escopo: `backend/src/modules/cancellation/cancellation.repository.ts` -- fronteira: produto -- cobre: CA-5 -- wave: 3 (depende T-1)
  (`disconnectAllSessions` por conta)
- **T-7** -- escopo: `backend/src/modules/queue/*.test.ts` -- fronteira: teste -- cobre: CA-1, CA-2, CA-7 -- wave: 4 (depende T-3)
  (colaborador responde com o business da conta; material da conta; lead do colaborador fora da lista do dono)
- **T-8** -- escopo: `backend/src/modules/plans/plans.repository.test.ts` + `cancellation` -- fronteira: teste -- cobre: CA-4, CA-5, CA-6 -- wave: 4 (depende T-5, T-6)
  (3 sessoes -> sem slot; expiracao derruba 3; downgrade 8->3 preserva 3)
- **T-9** -- escopo: `docs/produto/regras-de-negocio.md` -- fronteira: doc -- cobre: CA-8 -- wave: 1
  (linhas 53 e 240: "negocio compartilhado da conta; conversas por sessao")
- **T-10** -- escopo: deploy + validacao local -- fronteira: teste -- cobre: CA-9 -- wave: 5 (depende T-7, T-8)
  (`bash scripts/dev.sh up -d` + suite completa verde)

## Checklist

```bash
cd backend && npx vitest run          # 469 + novos, verde
npx tsc --noEmit                      # 0
grep -c 'business profile independente' ../docs/produto/regras-de-negocio.md   # 0
```
