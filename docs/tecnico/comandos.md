# Comandos — Hi Cleo

> Referência rápida: **aplicação local**, **aplicação em produção** e **instância WhatsApp**.
> Todos os comandos abaixo foram executados pelo menos uma vez.

## 0. Antes de tudo — dois ambientes, dois arquivos

| | Local | Produção |
| :--- | :--- | :--- |
| Arquivo de ambiente | `.env.local` | `.env` (**só no servidor**) |
| Comando | `scripts/dev.sh` | `scripts/deploy.sh` |
| Host | `localhost` | `hicleo.147-15-55-124.sslip.io` (até o DNS de `hicleo.com.br` apontar) |

> ⚠️ **Regra LOCAL PRIMEIRO**: nada vai para produção sem rodar local. Ver `deploy-producao.md` §Regra de ouro.

---

## 1. Local — a aplicação

```bash
bash scripts/dev.sh --check            # qual arquivo de ambiente será usado + avisos
bash scripts/dev.sh up -d --build      # sobe tudo (migrate roda antes do backend)
bash scripts/dev.sh ps                 # o que está de pé
bash scripts/dev.sh logs -f backend    # acompanhar log em tempo real
bash scripts/dev.sh down               # para (mantém os dados)
```

**Nunca** `docker compose up` direto no notebook: ele lê o `.env` (de produção). Use o script.

### Portas

| Serviço | URL |
| :--- | :--- |
| Frontend | http://localhost:3000 |
| Backend / API | http://localhost:3001 |
| Health | http://localhost:3001/health |
| Postgres | `localhost:5434` |
| Redis | `localhost:6379` |
| Evolution API | http://localhost:8082 |
| Postgres da Evolution | `localhost:5433` |

---

## 2. Produção — a aplicação

```bash
ssh -i ~/Downloads/ssh-key-2026-09-21.key ubuntu@147.15.55.124
cd /opt/hi-cleo

scripts/deploy.sh                                       # valida .env + build + up
sudo docker compose -f docker-compose.prod.yml ps        # status
sudo docker compose -f docker-compose.prod.yml logs -f backend
sudo docker compose -f docker-compose.prod.yml up -d --no-deps backend   # reinicia só o backend (~10s)
curl -s https://hicleo.147-15-55-124.sslip.io/health
```

### URLs públicas

| Caminho | Para quê |
| :--- | :--- |
| `/health` | saúde (server, database, redis, providers de IA) |
| `/` | landing |
| `/checkout` | checkout (vitrine quando `SERVICO_PAUSADO=true`) |
| `/conectar?code=ATIVAR-XXXX` | conectar o WhatsApp de um **usuário** |
| `/admin/conectar?token=<ADMIN_TOKEN>` | conectar a **Cleo** (`secretary`) |

> 🚫 **Nunca** `docker compose down -v` em produção: apaga banco, leads e o pareamento do WhatsApp.

---

## 3. Instância WhatsApp (Evolution)

Helper que funciona **igual nos dois ambientes** (mesmos nomes de container).

```bash
bash scripts/evo.sh sessoes              # instâncias no BANCO + status
bash scripts/evo.sh instancias           # instâncias na EVOLUTION + estado
bash scripts/evo.sh estado <instancia>   # open / close / connecting
bash scripts/evo.sh qr <instancia>       # QR para parear (mostra tamanho, não o conteúdo)
bash scripts/evo.sh logout <instancia>   # DESCONECTA — religar exige QR novo
bash scripts/evo.sh restart <instancia>
```

**Em produção**, prefixe com o ssh:

```bash
ssh -i ~/Downloads/ssh-key-2026-09-21.key ubuntu@147.15.55.124 \
  'cd /opt/hi-cleo && bash scripts/evo.sh sessoes'
```

Saída típica:

```
HTTP 200 — 2 instância(s)
  user-6c882991-d1da-473c-aa34-fe5e37d311c4      close
  secretary                                      open
```

### Como reconectar depois de um `logout`

| Instância | Onde escanear |
| :--- | :--- |
| `secretary` (a Cleo) | `/admin/conectar?token=<ADMIN_TOKEN>` |
| `user-<id>` (dono/colaborador) | `/conectar?code=<ATIVAR-XXXX>` |

---

## 4. Banco de dados

O nome do banco é **`hicleo`** nos dois ambientes (o `compose` fixa isso; o `DB_NAME` do `.env` não é usado para isso).

```bash
# local
docker exec hicleo-app-db psql -U hicleo -d hicleo -c '\dt'

# produção (no servidor)
docker exec hicleo-app-db psql -U hicleo -d hicleo -c "select count(*) from leads;"
```

### Consultas úteis

```sql
-- sessões e quando caíram
select instance_name, status, connected_at::time, disconnected_at::time
  from whatsapp_sessions;

-- leads por dono
select u.name as dono, l.name as cliente, l.status, l.last_interaction
  from leads l join users u on u.id = l.user_id order by l.created_at desc limit 20;

-- última conversa de um número
select m.direction, left(m.text, 120), m.timestamp
  from messages m join leads l on l.id = m.lead_id
 where l.phone = '<telefone>' order by m.timestamp desc limit 10;

-- conta + plano + colaboradores
select id, name, plan, subscription_status, owner_user_id from users order by created_at;

-- follow-ups agendados
select count(*), status from follow_ups group by status;
```

---

## 5. Testes

```bash
cd backend  && npx vitest run && npx tsc --noEmit
cd frontend && npx vitest run && npx tsc --noEmit
bash test/scripts/trocar-mp.test.sh        # 11 casos, roda em diretório temporário
```

### Harness E2E (precisa de backend de pé + provider de IA)

```bash
docker compose --profile e2e run --rm --build e2e-quality --single <cenario>
docker compose --profile e2e run --rm --build e2e-quality            # suíte inteira
```

---

## 6. Operação

| O quê | Comando |
| :--- | :--- |
| Pausar o serviço (vitrine) | `SERVICO_PAUSADO=true` no `.env` + `up -d --no-deps backend` — ver `operacao-pausa-atendimento.md` |
| Credenciais do Mercado Pago | `bash scripts/trocar-mp.sh status` · `sandbox` · `production` |
| Backup do banco | `bash scripts/backup-db.sh` |
| Saneamento de dados de teste | `bash scripts/saneamento-dados-teste.sh` (dry-run) · `--apply` |
| Trocar domínio | `bash scripts/trocar-dominio.sh` |
| Conectar a Cleo | `docs/tecnico/conectar-a-cleo.md` |

---

## 7. Diagnóstico rápido (3 comandos)

```bash
curl -s https://hicleo.147-15-55-124.sslip.io/health | head -c 300; echo
bash scripts/evo.sh sessoes
sudo docker compose -f docker-compose.prod.yml logs backend --since 10m | grep -iE 'error|warn' | tail -20
```

---

## 8. Armadilhas conhecidas

| Armadilha | Por quê |
| :--- | :--- |
| `docker compose up` no notebook | lê o `.env` de **produção**. Use `scripts/dev.sh` |
| `down -v` em produção | apaga banco, leads e o pareamento do WhatsApp |
| `-d hicleo_db` no psql | o banco é **`hicleo`**; `hicleo_db` no `.env` não é usado pelo compose |
| `curl` dentro do container | a imagem do backend é Alpine **sem curl** — use `scripts/evo.sh` |
| Achar que o QR aparece no log | ele **nunca** é logado (é artefato de pareamento) |
| Mexer só no banco para desconectar | o monitor reativa (FIX-009). Use `scripts/evo.sh logout` |
