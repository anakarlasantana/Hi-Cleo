# Desenho — DEPLOY-001

## O que está quebrado hoje

```
$ systemctl is-active docker
inactive

$ ss -ltnp | grep -E ':80|:443'
LISTEN  *:443     <- Caddy (afiliado)
LISTEN  *:80      <- Caddy (afiliado)

$ grep -n '80:80' docker-compose.prod.yml
19:      - "80:80"      <- nginx do Hi Cleo
20:      - "443:443"    <- colisao direta
```

Três consequências, em ordem de gravidade:

| # | Consequência | Efeito |
| :-- | :--- | :--- |
| 1 | `docker compose up` falha | `Bind for 0.0.0.0:443 failed: port is already allocated` |
| 2 | Se o nginx subisse em outra porta, TLS quebraria | dois terminadores, dois certificados |
| 3 | Sem Docker, nada do Hi Cleo sobe | bloqueio absoluto |

## Instalação do Docker

O `oracle-bootstrap.sh` do próprio repo já faz isso — mas ele também mexe em iptables, UFW e fail2ban,
e a VPS atual **não usa UFW**. Rodá-lo inteiro pode alterar o firewall que hoje funciona.

**Caminho seguro (só Docker):**

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable --now docker
docker --version && docker compose version
```

> Ubuntu 26.04 + arm64: o repositório oficial tem `arm64` e `noble`/`oracular` disponíveis. Se o
> `VERSION_CODENAME` não existir ainda no repo do Docker, usar `noble` explicitamente.

## Portas: o mapa completo da máquina

| Porta | Quem usa | Escopo |
| ---: | :--- | :--- |
| 22 | SSH | público |
| 80 / 443 | **Caddy** | público |
| 3000 | Affiliate `servidor.js` | `0.0.0.0` (hoje) |
| 9223 | Affiliate CDP | `127.0.0.1` |
| **3100** | Hi Cleo **frontend** | **`127.0.0.1` (novo)** |
| **3101** | Hi Cleo **backend** | **`127.0.0.1` (novo)** |
| 5432 / 6379 / 8080 | dbs, redis, evolution | **só rede interna** |

Escolha de 3100/3101: fora das faixas usadas, altas o bastante para não colidir com serviço futuro,
e agrupadas para serem reconhecidas de imediato em `ss -ltnp`.

## Mudanças no `docker-compose.prod.yml`

### 1. Remover o serviço `nginx`

```yaml
# APAGAR o bloco inteiro
#  nginx:
#    image: nginx:1.27-alpine
#    ports: ["80:80", "443:443"]
#    ...
```

O Caddy do host assume. Os arquivos `nginx/nginx.conf` e `nginx/ssl/` deixam de ser usados no
caminho de produção (podem ficar no repo como referência/dev).

### 2. Publicar apenas em loopback

```yaml
  frontend:
    # O Caddy (host) precisa de porta publicada para alcancar o container.
    # Loopback: nada exposto ao mundo, e 3100 nao colide com o :3000 do Affiliate.
    ports:
      - "127.0.0.1:3100:3000"
    # (remover o `expose: 3000`, redundante)

  backend:
    ports:
      - "127.0.0.1:3101:3001"
```

### 3. Conferir que os dados continuam fechados

```yaml
  app-db:        expose: ["5432"]     # sem ports
  evolution-db:  expose: ["5432"]     # sem ports
  redis:         expose: ["6379"]     # sem ports
  evolution-api: expose: ["8080"]     # sem ports
```

### 4. Rede

A rede `hicleo-network` continua como está. **Não** criar rede `proxy` compartilhada: como o Caddy
alcança o Hi Cleo por loopback, a rede extra só aumentaria a superfície.

## Decisões e por quês

- **Docker sem `oracle-bootstrap.sh`:** o script é idempotente, mas também reescreve iptables e
  habilita UFW. Na máquina onde o Affiliate está no ar, mudar firewall é risco sem contrapartida.
- **Loopback em vez de `host` network:** `network_mode: host` faria o Next e o Express disputarem
  portas com o Affiliate. Loopback é o menor privilégio possível.
- **3100/3101 em vez de 8080/8081:** 8080 é a porta interna da Evolution; usar a mesma faixa externa
  confunde diagnóstico.
- **Manter `nginx/` no repo:** serve para dev local e como referência das regras (rate limit, SSE).
  Removê-lo da produção é o que importa.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Instalar Docker reinicia rede do host e derruba o Affiliate | instalar fora de pico; o bot reconecta sozinho (~2 min, validado) |
| Imagem sem `arm64` (build falha no meio) | CA-5: verificar `manifest inspect` antes do `up` |
| `docker compose config` passa mas falta env obrigatória | CA-7 + `.env` completo em DEPLOY-004 |
| Loopback inacessível para o Caddy | o Caddy roda no mesmo host — `127.0.0.1` é exatamente o caminho certo |
| Esquecer o `nginx` removido e o `up` falhar | CA-2 reprova antes do deploy |
