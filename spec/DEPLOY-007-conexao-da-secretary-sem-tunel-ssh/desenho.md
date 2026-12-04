# Desenho — DEPLOY-007

> **Status: BACKLOG.** Esta spec **não** bloqueia o go-live. O caminho de hoje (túnel SSH, descrito em
> `DEPLOY-005`) resolve a conexão da `secretary`. Esta é a melhoria para o operador não depender do
> notebook, da API Key certa nem do IP do container.

## O que aconteceu em 02/12 (o que motivou a spec)

```
$ ssh -L 8080:<ip-do-container>:8080 ubuntu@vps     # precisa do IP, que muda a cada recriação
$ # login no manager com API Key...
❌ invalid credentials
```

Duas armadilhas, na ordem em que morderam:

| # | Armadilha | Efeito |
| :-- | :--- | :--- |
| 1 | O compose de produção **não publica** a 8080 (`expose` só) | o túnel precisa do IP do container (`172.18.0.6`), que muda ao recriar |
| 2 | A API Key foi copiada do `.env` do **notebook** | `5e2d6157…` ≠ `e5e292bb…` do servidor → `invalid credentials` |

Ambas somem se a página rodar **no servidor** e falar com a Evolution por dentro da rede Docker.

## Achado de produção (02/12/2026) — recriar o backend NÃO derruba a `secretary`

Ao reaplicar o backend (correção do webhook + `LOG_LEVEL=info`), o `connectionState` foi lido como
`close` no boot e **voltou a `open` sozinho**, sem QR:

```json
{"instance":{"instanceName":"secretary","state":"open"}}
ownerJid: "558597914065@s.whatsapp.net"
profile:  "Cleo - Secretária virtual"
```

Por quê: `DEL_INSTANCE=false` + volume `evolution_data` preservam a sessão do Baileys; o `close` do
boot é só o `monitor iniciado — estado inicial registrado` antes de a Evolution responder.

**Consequência para esta spec:** a página `/admin/conectar` é uma **comodidade**, não uma necessidade
de recuperação. O túnel SSH do DEPLOY-005 continua suficiente, e trocar de chip é raro.

**Consequência para operação:** deploy do backend é seguro a qualquer momento — não perde a conexão
da Cleo. Só trocar a imagem da `evolution-api` ou apagar o volume exigiria QR novo.

## Fluxo proposto

```
operador
  └─ GET /admin/conectar?token=<ADMIN_TOKEN>
       ├─ guard: token inválido/ausente → 404 (não revela a rota)
       ├─ backend lê EVOLUTION_API_KEY do próprio ambiente   ← nunca do browser
       ├─ backend chama Evolution (http://evolution-api:8080) SÓ para MONITOR_INSTANCE
       │     ├─ GET /instance/connect/secretary  → QR base64
       │     └─ GET /instance/connectionState/secretary → connecting | open | close
       ├─ página renderiza o QR + estado, com polling
       └─ ao virar "open": mostra o número e para o polling

Evolution ──(connection.update)──► backend /webhooks/evolution ──► log estruturado
```

## Contrato

| Rota | Método | Entrada | Saída |
| :--- | :--- | :--- | :--- |
| `/admin/conectar` | GET | `?token=` | HTML (página) — `404` sem token válido |
| `/admin/conectar/qr` | GET | `X-Admin-Token` | `{ state, qrCode?, number? }` |
| `/admin/conectar/status` | GET (SSE) | `X-Admin-Token` | stream `{ state, number? }` |

Regras do contrato:

- **`MONITOR_INSTANCE` é o único nome aceito.** O handler não recebe nome de instância por parâmetro —
  ele sempre usa `env.MONITOR_INSTANCE`. Isso elimina por construção a possibilidade de tocar em
  `user-*`/`invite-*`.
- **`404`, não `401`,** quando o token falha: não confirmar que a rota existe.
- **Token em tempo constante:** `crypto.timingSafeEqual` sobre buffers do mesmo tamanho (comparar
  comprimentos antes, sem vazar).
- **O QR nunca é logado.** Se a chamada falhar, logar só `motivo`, nunca o payload.

## Onde mora cada peça

| Arquivo | Responsabilidade | Não faz |
| :--- | :--- | :--- |
| `backend/src/modules/admin/admin.controller.ts` (novo) | rotas `/admin/conectar*`, guard, rate limit | não fala com a Evolution direto |
| `backend/src/modules/admin/admin.service.ts` (novo) | valida token, chama `messaging.getQrCode/getStatus` com `MONITOR_INSTANCE` | não conhece HTTP |
| `frontend/app/admin/conectar/page.tsx` (novo) | container + polling do estado | não vê a API Key |
| `.env` | `ADMIN_TOKEN` (novo) | — |

Reutiliza o que já existe: `messages → getQrCode(instance)` e `getStatus(instance)` do
`evolution.port.ts`, e o padrão de SSE já usado em `/api/activation/qrcode/:code/status`.

## Decisões e por quês

- **Página no backend, não no frontend, para o QR:** a API Key da Evolution nunca pode chegar ao
  browser. O frontend recebe só `{ state, qrCode }` já pronto.
- **`MONITOR_INSTANCE` fixo, sem parâmetro:** o erro mais caro possível aqui é um operador distraído
  conectar o chip da Cleo na instância de um cliente. Não dar a opção é mais seguro que validar.
- **`404` em vez de `401`:** não anuncia a rota para quem está varrendo (e sabemos que scanners batem
  em <5 min — ver DEPLOY-003).
- **`ADMIN_TOKEN` e não sessão/usuário:** não há tabela de admins no produto; um segredo longo em env
  resolve com uma linha e não cria um segundo sistema de identidade.
- **Polling e não SSE, na primeira versão:** o SSE do QR do cliente já existe e pode ser reaproveitado;
  aqui o polling a cada 3 s é suficiente e mais simples de depurar. SSE fica como upgrade.
- **Não reusar `/api/activation/qrcode/:code`:** aquela rota exige `activation_code` de cliente e
  deriva a instância de `user.id` — semântica diferente.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `ADMIN_TOKEN` vaza (log, print, histórico) | nunca logar; rate limit; rotação documentada |
| Operador conecta o chip pessoal na `secretary` | a página exibe o `profileName` atual e pede confirmação |
| QR exposto em cache/proxy | `Cache-Control: no-store` na rota do QR |
| Rota vira vetor de brute force | rate limit 10/min + token de 32 bytes |
| Instância não existe ainda | `ensureEvolutionInstance` já cria no boot; a página mostra `connecting` |
| Alguém apaga `ADMIN_TOKEN` do `.env` e a rota some | a página não é caminho crítico (DEPLOY-005 é o plano B) |
| Diferença de `.env` entre máquinas (causa do bug de hoje) | a página não recebe chave: ela lê do ambiente |

## Alternativa descartada

**Expor o Evolution Manager em `evo.hicleo.com.br`** com Basic Auth: zero código, mas o manager
permite **criar, apagar e derrubar qualquer instância**, incluindo as de clientes pagantes. Uma
credencial vazada ali é perda de dados de todos os clientes. Descartado.

## Estado: implementado (05/12/2026)

| Peça | Arquivo |
| :--- | :--- |
| Serviço (token, estado, QR) | `backend/src/modules/admin/admin.service.ts` |
| Rotas `/api/admin/conectar/{estado,qr}` | `backend/src/modules/admin/admin.controller.ts` |
| Rate limit 10/min | `adminRateLimit` em `shared/middleware/security.ts` |
| Tela | `frontend/app/admin/conectar/` (+ `layout.tsx` com `noindex`) |
| Flag | `ADMIN_TOKEN` (min 32, opcional) em `shared/config/env.ts` |

### Decisões de implementação

- **404, não 401/403.** Quem não tem o token não distingue a rota de uma
  inexistente. O mesmo vale para o rate limit, que responde 404 ao estourar —
  antes 429 já revelaria que existe algo ali.
- **Uma instância, por construção.** Nenhum método público recebe nome de
  instância; todos usam `env.MONITOR_INSTANCE`. `user-<id>` e `invite-*` são
  inalcançáveis porque não há parâmetro, não porque uma validação de string os
  bloqueia. Há teste que falha se alguém adicionar o parâmetro.
- **Token por header, não por query.** Query entra em log de acesso e em
  `Referer`. A página lê o token da URL (é um link de emergência) e o repassa no
  header `X-Admin-Token`.
- **Já conectado não busca QR.** A Evolution responderia 400 e poluiria o log a
  cada 3 s de polling.
- **Erro da Evolution não derruba a tela.** `getStatus` com exceção vira
  `close`; `getQrCode` com exceção vira `qrCode: null` + `warn` **sem** o corpo
  da resposta (que pode conter o QR).

### Número exibido

A tela mostra `SECRETARY_PHONE` como **número esperado**, não como confirmação:

```ts
numeroEsperado: env.SECRETARY_PHONE
```

A instância `secretary` não tem linha em `whatsapp_sessions` (não pertence a
nenhum usuário, por desenho), então não há número pareado para ler. Chamar de
"esperado" evita a leitura errada de que o sistema confirmou o pareamento.

### Prova

`admin.service.test.ts` — **18 testes**: token certo/errado/tamanho diferente/
ausente; token nunca logado; instância sempre `MONITOR_INSTANCE`; conectado não
busca QR; erro vira `close`; QR nunca em log nem em mensagem de erro.
