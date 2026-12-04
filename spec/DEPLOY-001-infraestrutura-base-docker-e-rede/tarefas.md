# Tarefas -- DEPLOY-001

- **T-1** -- escopo: servidor (apt + repo oficial Docker) -- fronteira: infra -- cobre: CA-1 -- wave: 1
  (docker-ce, cli, containerd, compose-plugin; `enable --now`; NÃO rodar `oracle-bootstrap.sh` inteiro)
- **T-2** -- escopo: `docker-compose.prod.yml` -- fronteira: produto -- cobre: CA-2 -- wave: 1
  (apagar o serviço `nginx` por inteiro, incluindo volumes e `depends_on` que apontavam para ele)
- **T-3** -- escopo: `docker-compose.prod.yml` -- fronteira: produto -- cobre: CA-3, CA-4 -- wave: 1
  (`frontend: 127.0.0.1:3100:3000`, `backend: 127.0.0.1:3101:3001`; dbs/redis/evolution só `expose`)
- **T-4** -- escopo: verificação de imagens -- fronteira: teste -- cobre: CA-5 -- wave: 2 (depende T-1)
  (`docker manifest inspect` em cada imagem, confirmando `arm64`)
- **T-5** -- escopo: `docker-compose.prod.yml` (depends_on) -- fronteira: produto -- cobre: CA-6 -- wave: 1
  (`migrate` → `service_completed_successfully`; backend depende de app-db/redis/evolution healthy)
- **T-6** -- escopo: validação -- fronteira: teste -- cobre: CA-7 -- wave: 2 (depende T-2, T-3)
  (`docker compose -f docker-compose.prod.yml config` sem erro; grep confirmando ausência de 80/443)

## Checklist de execução

```bash
# 1. Docker (T-1)
docker --version && docker compose version

# 2. Compose sem nginx e com loopback (T-2, T-3)
grep -n 'nginx\|80:80\|443:443' docker-compose.prod.yml   # deve vir vazio
grep -n 'ports:' -A2 docker-compose.prod.yml              # so 3100 e 3101

# 3. arm64 (T-4)
for img in evoapicloud/evolution-api:v2.3.7 postgres:16-alpine redis:7-alpine; do
  echo "== $img"; docker manifest inspect "$img" | grep -m1 architecture
done

# 4. Config valido (T-6) — ainda sem subir
docker compose -f docker-compose.prod.yml config >/dev/null && echo "config OK"

# 5. Subir (depois de DEPLOY-004 preencher o .env)
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d

# 6. Conferir que nada vazou para fora
ss -ltnp | grep -E ':3100|:3101'    # deve mostrar 127.0.0.1, nunca *
ss -ltnp | grep -E ':80 |:443 '     # deve mostrar so o caddy
```

## Não fazer

- ❌ Rodar `scripts/oracle-bootstrap.sh` — ele mexe em iptables/UFW/fail2ban e a VPS não usa UFW.
- ❌ Publicar `0.0.0.0:3100` — o Caddy está no mesmo host, loopback basta.
- ❌ Subir antes de DEPLOY-004: sem `.env` de produção o `migrate` falha e o backend não inicia.
