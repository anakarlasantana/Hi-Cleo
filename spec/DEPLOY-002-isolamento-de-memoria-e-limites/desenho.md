# Desenho — DEPLOY-002

## Orçamento medido x disponível

```
VPS: 2 OCPU / 12 GB (11 Gi no SO) / 10 Gi disponiveis
Affiliate (medido, systemd):        2,13 GB
SO + Caddy + journald + snapd:      0,16 GB
----------------------------------------------
sobra para o Hi Cleo:              ~8,7 GB
```

E o teto somado do compose **antes** desta spec:

| Serviço | Teto atual | Veredito |
| :--- | ---: | :--- |
| nginx | 64 MB | sai (DEPLOY-001) |
| backend | 512 MB | ok |
| frontend | 256 MB | ok em runtime |
| redis | 128 MB | ok |
| **app-db** | **256 MB** | ❌ **gargalo** |
| evolution-api | 512 MB | ok |
| evolution-db | 256 MB | ok |
| **Soma** | **~1,98 GB** | cabe |

O problema não é a soma — é **onde** o teto está baixo e **onde não há teto nenhum** (build).

## Pico do build

```
next build --webpack  (Next 16 + React 19 + Sentry + Tailwind 4)
  medido: ~3,6 GB de RSS no container builder
```

O container `builder` **não herda** `deploy.resources` (é estágio de build, não serviço). Sem
`NODE_OPTIONS`, o Node usa o default do heap e pode passar de 3,6 GB — em 2 vCPU livres, isso é o
evento mais provável de acionar o OOM killer.

## Mudanças no `docker-compose.prod.yml`

### 1. `app-db` de 256 MB → 1 GB

```yaml
  app-db:
    deploy:
      resources:
        limits:
          cpus: "0.5"
          memory: 1G          # era 256M
```

Por que 1 GB: o Postgres começa com `shared_buffers` derivado da RAM disponível. Com 256 MB de teto,
ele não tem cache de página útil — toda leitura vai ao disco, e uma consulta de listagem de leads
passa de dezenas de ms para centenas. **É a diferença entre a Cleo responder em 1 s e em 4 s.**

### 2. `frontend` com teto de heap em runtime

```yaml
  frontend:
    environment:
      - HOSTNAME=0.0.0.0
      - NODE_OPTIONS=--max-old-space-size=384    # teto do heap do server.js
    deploy:
      resources:
        limits:
          cpus: "0.5"
          memory: 384M        # era 256M (heap de 384 precisa de folga)
```

### 3. `backend` com teto de heap

```yaml
  backend:
    environment:
      - NODE_OPTIONS=--max-old-space-size=448
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M        # mantem
```

### 4. Build com teto de heap

No `scripts/deploy.sh` (e no comando manual):

```bash
# O builder nao tem teto de cgroup. Sem isto, o Node cresce ate o OOM killer decidir.
NODE_OPTIONS="--max-old-space-size=3072" \
  docker compose -f docker-compose.prod.yml build backend frontend migrate
```

> 3072 MB deixa o build confortável (medido 3,6 GB de RSS total, dos quais ~2,5 GB são heap) com
> teto, e ainda sobra memória para o Affiliate e os containers em regime.

## Tabela final de tetos

| Serviço | Teto | Justificativa |
| :--- | ---: | :--- |
| backend | 512 MB | Express + BullMQ worker |
| frontend | 384 MB | Next standalone |
| redis | 128 MB | `--maxmemory 100mb` |
| **app-db** | **1 GB** | **cache do Postgres** |
| evolution-api | 512 MB | + 1 Chromium por instância |
| evolution-db | 256 MB | banco da Evolution |
| **Soma** | **2,8 GB** | cabe folgado em 11 Gi |

## Decisões e por quês

- **Não reduzir `evolution-api` abaixo de 512 MB:** ele abre um Chromium por instância de WhatsApp.
  Cortar memória ali derruba o pareamento do QR — pior que qualquer lentidão.
- **`app-db` 1 GB e não 2 GB:** o beta tem ~10 donos; 1 GB é mais que suficiente e preserva folga
  para o pico do build.
- **Não usar `mem_limit` (legacy):** o repo usa `deploy.resources.limits`, que o Compose v2 respeita
  fora de swarm. Manter consistência.
- **`--max-old-space-size=3072` só no build:** em runtime, 384/448 são suficientes; se o Node
  precisasse de 3 GB em regime, haveria vazamento — e aí o teto é o sintoma correto.
- **Nada de `restart: always` novo:** já está em todos os serviços.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `app-db` 1 GB em máquina de 12 GB disputando com build | build noturno + teto de heap |
| Postgres reinicia por cgroup oom em import grande | migrações são pequenas; se acontecer, subir para 1,5 GB |
| `--max-old-space-size=384` baixo demais para SSR | Next standalone usa pouco; se der OOM no Node, subir para 512 |
| Build sem swap e sem teto | CA-3 + CA-7 (validar `swapon` e ausência de `Killed`) |
| Cliente sente lentidão em pico | é CPU (2 vCPU), não RAM — mitigado por Cloudflare cache (DEPLOY-003) |
