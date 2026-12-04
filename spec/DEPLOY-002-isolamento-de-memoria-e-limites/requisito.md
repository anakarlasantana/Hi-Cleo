---
id: DEPLOY-002
titulo: Isolamento de memoria e limites de recurso
persona: operadora
prioridade: ALTA
origem: "02/12/2026: o compose de producao limita app-db a 256M (gargalo de Postgres — shared_buffers inutil), o next build consome ~3,6 GB de pico e a VPS tem 2 vCPU compartilhados com o Chromium do Affiliate (2,13 GB). Medido: 11 Gi de RAM e 10 Gi disponiveis, sem swap. Sem teto explicito, o build pode ser morto pelo OOM killer."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **limites de memória explícitos e um build que não derrube a máquina**, para o
Hi Cleo rodar ao lado do Affiliate sem que nenhum dos dois seja morto pelo OOM killer em pico.

## Regras de negócio

- **O gargalo do beta não é CPU, é RAM do Postgres.** `app-db` com 256 MB não tem `shared_buffers`
  útil: query lenta vira resposta lenta da Cleo, que é o que o cliente sente.
- **`app-db` sobe para 1 GB.** É o único container cujo limite estava abaixo do necessário.
- **`frontend` e `backend` ganham teto de runtime**, para um memory leak não consumir a máquina.
- **O build é o pico real.** `next build` precisa de teto próprio (`--max-old-space-size`) — sem ele,
  o container builder come tudo.
- **O Affiliate nunca é limitado por cgroup.** A prioridade dele é `OOMScoreAdjust=-900`
  (FEAT-028, repo irmão). Aqui só se limita o Hi Cleo.
- **Build fora do horário de pico.** 12-14h e 19-22h são as janelas quentes do Affiliate.
- **Sem GPU, sem ffmpeg no host para o Hi Cleo.** Ele não usa — não herda esse peso.

## Critérios de aceite

- **CA-1** — O serviço `app-db` shall ter `deploy.resources.limits.memory` de **1G** (era 256M).
  prova: `unit:grep -n 'app-db:' -A 30 docker-compose.prod.yml | grep 'memory: 1G'`
- **CA-2** — `backend`, `frontend`, `redis`, `evolution-api` e `evolution-db` shall manter teto de
  memória explícito, e a soma dos tetos shall ser **≤ 3,5 GB** (de 12 GB).
  prova: `unit:soma dos memory limits no compose`
- **CA-3** — O build do `frontend` shall rodar com `NODE_OPTIONS=--max-old-space-size=3072`,
  garantindo teto de heap mesmo com swap disponível.
  prova: `unit:grep -n 'max-old-space' scripts/deploy.sh Dockerfile frontend/Dockerfile 2>/dev/null`
- **CA-4** — O runtime do `frontend` shall declarar `NODE_OPTIONS=--max-old-space-size=384`.
  prova: `unit:grep -n 'max-old-space' docker-compose.prod.yml`
- **CA-5** — O `docker compose up` shall manter a memória total em regime **abaixo de 4 GB**, com
  **≥ 7 GB livres** dos 11 Gi visíveis ao SO.
  prova: `manual:free -h` após 10 min de operação
- **CA-6** — O build shall ser executado fora das janelas `HORAS_QUENTES` do Affiliate (12-14h, 19-22h)
  e nunca em paralelo a um deploy do bot.
  prova: `manual:timestamp do build no histórico`
- **CA-7** — Após o build, `swapon --show` shall listar o swap ativo (criado em FEAT-028) e o build
  shall concluir sem `Killed` no log.
  prova: `manual:swapon --show && grep -i killed` (sem resultado)

## Não-objetivos

- Não altera limites de CPU além do que já existe (o teto de 4.0 CPU no compose é nominal).
- Não cria swap (é FEAT-028, repo `affiliate-automation`).
- Não mexe no `OOMScoreAdjust` do Affiliate.
- Não otimiza o tamanho da imagem nem o tempo de build.
- Não dimensiona para mais de ~10 donos (o gargalo real nessa faixa é a IA, não a VPS).
