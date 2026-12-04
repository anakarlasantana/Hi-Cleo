---
id: DEPLOY-001
titulo: Infraestrutura base, Docker e rede
persona: operadora
prioridade: CRITICA
origem: "02/12/2026 na VPS 147.15.55.124: systemctl is-active docker = inactive (Docker nao instalado). O docker-compose.prod.yml publica o servico `nginx` em 80:80 e 443:443, mas o Caddy do Affiliate ja ocupa as duas portas — o `up` falharia com 'address already in use'. Nenhuma porta do Hi Cleo pode ficar exposta ao mundo alem do Caddy."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **instalar o Docker e ajustar o compose de produção** para o Hi Cleo subir na
mesma VPS do Affiliate **sem disputar porta** com o Caddy que mantém o bot no ar.

## Regras de negócio

- **Docker nunca esteve nesta máquina.** Instalar com o repositório oficial (não o `docker.io` do
  apt do Ubuntu 26.04, que pode estar defasado para `compose v2`).
- **O `nginx` sai do compose de produção.** O Caddy no host já termina TLS para o Affiliate e vai
  terminar para o Hi Cleo. Dois terminadores na mesma porta é falha garantida.
- **Só o loopback publica.** `frontend` e `backend` passam a `ports: 127.0.0.1:3100` e
  `127.0.0.1:3101`. Nada de `0.0.0.0`.
- **As portas 3100/3101 são escolhidas por não colidirem** com `3000` (Affiliate), `9223` (CDP) e
  `80/443` (Caddy).
- **`app-db`, `evolution-db` e `redis` continuam apenas `expose`.** Banco nunca na rede pública.
- **ARM64 é o alvo.** Todas as imagens precisam de variante `linux/arm64`; o build roda nativo na
  instância (sem `buildx` cross).
- **`migrate` roda antes do `backend`** (`service_completed_successfully`) — é o contrato atual e
  não muda.

## Critérios de aceite

- **CA-1** — O servidor shall ter Docker Engine + plugin `compose v2` instalados, e
  `docker compose version` shall responder.
  prova: `manual:docker --version && docker compose version`
- **CA-2** — O `docker-compose.prod.yml` shall **não conter** o serviço `nginx`, e nenhum serviço
  shall publicar `80` ou `443`.
  prova: `unit:grep -rn '80:80\|443:443' docker-compose.prod.yml` (sem resultados)
- **CA-3** — `frontend` shall publicar `127.0.0.1:3100:3000` e `backend` shall publicar
  `127.0.0.1:3101:3001`; todos os demais serviços shall usar `expose`.
  prova: `unit:grep -n 'ports:' -A2 docker-compose.prod.yml`
- **CA-4** — `app-db`, `evolution-db` e `redis` shall continuar sem `ports:` (apenas `expose`).
  prova: `unit:grep -n 'ports:' -A2 docker-compose.prod.yml`
- **CA-5** — Todas as imagens shall ter variante `linux/arm64` disponível (verificado com
  `docker manifest inspect`), incluindo `evoapicloud/evolution-api`, `postgres:16-alpine`,
  `redis:7-alpine` e os builds locais de `backend`/`frontend`.
  prova: `manual:docker manifest inspect <imagem> | grep arm64`
- **CA-6** — O serviço `migrate` shall rodar antes do `backend` e o `backend` shall depender de
  `service_completed_successfully`.
  prova: `unit:grep -n 'service_completed_successfully' docker-compose.prod.yml`
- **CA-7** — O `docker compose config` shall validar sem erro e sem variável obrigatória ausente.
  prova: `manual:docker compose -f docker-compose.prod.yml config >/dev/null`

## Não-objetivos

- Não altera o Caddy nem o bloco do Affiliate (isso é FEAT-028 no repo `affiliate-automation`).
- Não configura TLS nem domínio (DEPLOY-003).
- Não define senhas nem tokens (DEPLOY-004).
- Não mexe em `deploy.resources.limits` de memória (DEPLOY-002).
- Não migra o Affiliate para Docker.
