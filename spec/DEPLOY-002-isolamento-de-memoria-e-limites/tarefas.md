# Tarefas -- DEPLOY-002

- **T-1** -- escopo: `docker-compose.prod.yml` (`app-db`) -- fronteira: produto -- cobre: CA-1 -- wave: 1
  (`memory: 1G`; era `256M`)
- **T-2** -- escopo: `docker-compose.prod.yml` (`frontend`, `backend`) -- fronteira: produto -- cobre: CA-2, CA-4 -- wave: 1
  (`NODE_OPTIONS=--max-old-space-size=384` no frontend, `448` no backend; `memory` do frontend 256M→384M)
- **T-3** -- escopo: `scripts/deploy.sh` -- fronteira: produto -- cobre: CA-3 -- wave: 1
  (`NODE_OPTIONS="--max-old-space-size=3072"` no `docker compose build`)
- **T-4** -- escopo: `scripts/deploy.sh` -- fronteira: produto -- cobre: CA-6 -- wave: 1
  (guarda de horário: abortar build entre 12-14h e 19-22h, com `--force` para override)
- **T-5** -- escopo: validação em produção -- fronteira: teste -- cobre: CA-5, CA-7 -- wave: 2 (depende T-1..T-4)
  (`free -h` após 10 min; `swapon --show`; ausência de `Killed` no log do build)

## Números de referência para a validação

| Momento | RAM usada esperada | Livre esperada |
| :--- | ---: | ---: |
| Regime (Hi Cleo + Affiliate) | ~3,7 GB | ~7,3 GB |
| Pico do build | ~7,3 GB | ~3,7 GB |

Se em regime o `used` passar de 6 GB, há vazamento ou teto mal configurado.

## Checklist de execução

```bash
# 1. Conferir tetos no compose (T-1, T-2)
grep -n 'memory:' docker-compose.prod.yml
#   esperado: 1G (app-db) · 384M (frontend) · 512M (backend/evolution) · 256M (dbs) · 128M (redis)

grep -n 'max-old-space' docker-compose.prod.yml
#   esperado: 384 (frontend) e 448 (backend)

# 2. Build com teto (T-3)
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f docker-compose.prod.yml build backend frontend migrate 2>&1 | tee /tmp/build.log
grep -i 'killed' /tmp/build.log && echo "ATENCAO: build morto por OOM" || echo "build OK"

# 3. Swap visivel (T-5, criado em FEAT-028)
swapon --show

# 4. Memoria em regime (T-5), apos 10 minutos no ar
free -h
docker stats --no-stream --format \
  "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}"
```

## Não fazer

- ❌ Baixar `evolution-api` abaixo de 512 MB — ele abre um Chromium por instância.
- ❌ Rodar `next build` sem `NODE_OPTIONS` — o builder não tem teto de cgroup.
- ❌ Buildar entre 12-14h e 19-22h (janelas quentes do Affiliate).
