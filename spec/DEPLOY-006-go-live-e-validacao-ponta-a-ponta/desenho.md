# Desenho — DEPLOY-006

## A jornada que precisa passar

```
1  cliente abre https://hicleo.com.br                    [landing]
2  escolhe plano -> /checkout                            [checkout]
3  PIX ou cartao -> MP processa                          [MP]
4  MP chama /webhooks/mercadopago                        [webhook, HMAC]
5  backend cria user + activation_code
6  frontend redireciona -> /ativacao  (polling 3s)       [ativacao]
7  cliente manda o codigo no WhatsApp da Cleo            [Evolution]
8  Cleo faz onboarding (5 perguntas)                     [IA]
9  Cleo orienta voltar a tela -> /conectar               [QR, SSE]
10 cliente escaneia o QR                                 [Evolution]
11 Cleo responde um cliente final                        [fim a fim]
```

Cada seta é um ponto de falha. A validação percorre na ordem e para no primeiro erro — não adianta
testar o QR se o pagamento não gera código.

## Ordem de validação (de baixo para cima)

| Camada | O que prova | Se falhar, volte para |
| :--- | :--- | :--- |
| 1. Infra | containers `healthy`, portas loopback | DEPLOY-001 / 002 |
| 2. Domínio | 200 no apex, 301 em `www`, TLS válido | DEPLOY-003 |
| 3. Config | bundle sem `localhost`, `WEBHOOK_URL` interno | DEPLOY-004 |
| 4. Pagamento | PIX e cartão geram `activation_code` | DEPLOY-005 |
| 5. WhatsApp | QR escaneia, webhook chega, Cleo responde | DEPLOY-005 |
| 6. Convivência | Affiliate intacto, memória sob controle | FEAT-028 (repo irmão) |

## Comandos de validação, por camada

### 1. Infra

```bash
cd /opt/hi-cleo
docker compose -f docker-compose.prod.yml ps          # tudo Up/healthy
ss -ltnp | grep -E ':3100|:3101'                     # 127.0.0.1, nunca *
ss -ltnp | grep -E ':80 |:443 '                      # so o caddy
```

### 2. Domínio

```bash
curl -sI https://hicleo.com.br | head -1             # HTTP/2 200
curl -sI http://hicleo.com.br  | head -1             # 308 -> https
curl -sI https://www.hicleo.com.br | head -1         # 301 -> apex
dig +short hicleo.com.br                             # IP da Cloudflare
dig +short 147-15-55-124.sslip.io                    # 147.15.55.124 (DNS Only)
```

### 3. Config (prova de que o bundle não tem dev)

```bash
docker exec hicleo-frontend sh -c "grep -ro 'localhost:3001' /app/.next | head -3"   # vazio
docker exec hicleo-frontend sh -c "grep -ro 'hicleo.com.br' /app/.next | head -2"     # presente
docker exec hicleo-backend printenv WEBHOOK_URL                                      # interno
```

### 4. Pagamento

```bash
# API responde pela mesma origem
curl -s https://hicleo.com.br/api/activation/plans | head -c 300

# Depois de um PIX real de valor minimo:
docker exec hicleo-app-db psql -U hicleo -d hicleo -c \
  "select code, user_id, used, created_at from activation_codes order by created_at desc limit 3;"

# Webhook chegou?
docker compose -f docker-compose.prod.yml logs backend | grep -i mercadopago | tail -20
```

### 5. WhatsApp

```bash
# instancia conectada?
curl -s -H "apikey: $EVOLUTION_API_KEY" \
  http://127.0.0.1:8080/instance/fetchInstances | grep -o '"state":"[a-z]*"' | sort -u
#   esperado: "state":"open"

# webhook interno chegando (sem 401)
docker compose -f docker-compose.prod.yml logs backend | grep -c '401'    # 0
docker compose -f docker-compose.prod.yml logs backend | grep -i 'webhook' | tail
```

### 6. Convivência com o Affiliate

```bash
ss -ltnp | grep :3000                        # servidor.js de pe
curl -sI https://147-15-55-124.sslip.io/go | head -1      # redirect do link da bio
systemctl is-active affiliate-automation     # active
free -h                                      # used < 6 GB
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}'
```

## Matriz de decisão do go-live

| Resultado | Ação |
| :--- | :--- |
| Todos os CA passam | **go-live liberado** — divulgar o link |
| Falha em 1-3 | não divulgar; corrigir infra/domínio/config |
| Falha em 4 (PIX) | não divulgar; **dinheiro entra sem acesso** = pior cenário |
| Falha em 5 (QR) | pode vender? **não** — sem onboarding o cliente não usa |
| Falha em 6 (Affiliate) | **rollback imediato** — o que fatura é o Affiliate |

## Plano de rollback

```bash
# 1. Parar so o Hi Cleo (o Affiliate nao e tocado)
docker compose -f docker-compose.prod.yml down

# 2. Caddy: restaurar o backup (remove o bloco hicleo)
sudo cp /etc/caddy/Caddyfile.bak.<carimbo> /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy

# 3. Conferir que o Affiliate esta intacto
systemctl is-active affiliate-automation
curl -sI https://147-15-55-124.sslip.io/health | head -1
```

## Decisões e por quês

- **Testar pagamento real de valor mínimo:** o sandbox do MP não exercita a credencial `APP_USR-` nem
  o webhook de produção. Um PIX de R$ 0,01 e um estorno prova o caminho que o cliente vai usar.
- **Validar `dig` do sslip.io:** é o único jeito de garantir que ninguém ligou o proxy laranja nele —
  e o sintoma (Meta falhando em 9004) aparece horas depois, sem relação aparente.
- **Checar `used` em `activation_codes`:** o código pode nascer e falhar no consumo; olhar as duas
  colunas cobre o caminho inteiro.
- **Parar o Hi Cleo antes de mexer no Caddy, no rollback:** o inverso deixaria o Caddy apontando para
  um container morto e geraria 502 em vez de 200.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Divulgar antes de validar o PIX | matriz de decisão: falha em 4 **bloqueia** o go-live |
| Cliente paga e não recebe código | CA-4 + monitorar `activation_codes` nas primeiras vendas |
| Webhook MP atrasa em produção | conferir no painel MP o histórico de entregas |
| Cleo conecta mas não responde | CA-7 (mensagem de outro número) |
| Affiliate degradado | CA-8/CA-9 + rollback |
| Swap sendo usado em regime | CA-9 (`free -h` mostra swap em uso ≈ 0) |
