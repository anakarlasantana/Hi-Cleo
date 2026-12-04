# Tarefas -- DEPLOY-007

> **Backlog.** Não bloqueia o go-live. Executar depois que o fluxo comercial estiver validado
> (DEPLOY-006 concluído).

- **T-1** -- escopo: `backend/src/modules/admin/admin.service.ts` (novo) -- fronteira: produto -- cobre: CA-4, CA-5 -- wave: 1 ✅
  (`validarToken` com `timingSafeEqual`; `estadoDaSecretary()` usando sempre `env.MONITOR_INSTANCE`;
  `qrDaSecretary()`; nenhum nome de instância entra por parâmetro)
- **T-2** -- escopo: `backend/src/modules/admin/admin.controller.ts` (novo) -- fronteira: produto -- cobre: CA-1, CA-8
  -- wave: 2 (depende T-1) (`GET /admin/conectar`, `/admin/conectar/qr`; guard 404; rate limit 10/min;
  `Cache-Control: no-store`)
- **T-3** -- escopo: `backend/src/index.ts` + `.env.example` -- fronteira: produto -- cobre: CA-1 -- wave: 2 ✅
  (montar o router; documentar `ADMIN_TOKEN`)
- **T-4** -- escopo: `frontend/app/admin/conectar/page.tsx` (novo) -- fronteira: produto -- cobre: CA-2, CA-3
  -- wave: 3 (depende T-2) (renderiza QR + estado; polling 3 s; para ao ficar `open`; mostra o número)
- **T-5** -- escopo: `backend/src/modules/admin/*.test.ts` (novo) -- fronteira: teste -- cobre: CA-4, CA-5, CA-8
  -- wave: 1 (token errado/certo; recusa `user-*` e `invite-*` por construção; rate limit aplicado)
- **T-6** -- escopo: log estruturado no webhook -- fronteira: produto -- cobre: CA-6, CA-7 -- wave: 2 ✅
  (`connection.update` loga `instance`/`state`/`number`; garante que o QR nunca entra em log)
- **T-7** -- escopo: `spec/DEPLOY-005/desenho.md` -- fronteira: doc -- cobre: — -- wave: 4 ✅
  (DEPLOY-005 aponta para `/admin/conectar`; runbook criado em `docs/tecnico/conectar-a-cleo.md`)

## Checklist de execução

```bash
# 1. Gerar o token (no servidor)
openssl rand -hex 32            # cole em ADMIN_TOKEN no .env

# 2. Rebuild do backend + frontend
NODE_OPTIONS="--max-old-space-size=3072" docker compose -f docker-compose.prod.yml build backend frontend
docker compose -f docker-compose.prod.yml up -d --no-deps backend frontend

# 3. Sem token -> 404 (CA-1)
curl -s -o /dev/null -w '%{http_code}\n' https://hicleo.com.br/admin/conectar     # 404

# 4. Com token -> página com QR (CA-2)
#    abrir https://hicleo.com.br/admin/conectar?token=<ADMIN_TOKEN>

# 5. Depois do scan (CA-3, CA-6)
curl -s -H "X-Admin-Token: <ADMIN_TOKEN>" https://hicleo.com.br/admin/conectar/qr
#    esperado: {"state":"open","number":"55..."}
docker compose -f docker-compose.prod.yml logs backend | grep connection.update

# 6. QR nunca em log (CA-7)
grep -rc 'base64' logs/ 2>/dev/null || echo "0 (ok)"
```

## Definição de pronto

- [ ] `ADMIN_TOKEN` gerado e no `.env` do servidor (não no repositório)
- [ ] Rota sem token responde **404**
- [ ] Página mostra QR da `secretary` e o estado muda para `open` após o scan
- [ ] `connection.update` aparece no log do backend
- [ ] Teste unitário prova que `user-*`/`invite-*` são inalcançáveis
- [ ] `grep` confirma que nenhum QR foi logado
