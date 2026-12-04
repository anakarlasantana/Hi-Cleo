---
id: DEPLOY-007
titulo: Conexao da instancia secretary sem tunel SSH
persona: operadora
prioridade: MEDIA
origem: "02/12/2026 conectar a Cleo exigiu tunel SSH (ssh -L 8080:<ip-do-container>:8080) + login no Evolution Manager. No caminho, a API Key foi copiada do .env LOCAL do notebook (5e2d6157...) em vez do servidor (e5e292bb...), resultando em 'invalid credentials'. O IP do container (172.18.0.6) muda a cada recriacao, e o compose de producao nao publica a 8080. Nao existe nenhum caminho documentado no produto para o operador conectar a 'secretary'."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **conectar (ou reconectar) o WhatsApp da Cleo por uma página do próprio produto**,
sem túnel SSH, sem copiar API Key na mão e sem descobrir o IP do container — para trocar de chip ou
recuperar a sessão sem depender do meu notebook.

## Regras de negócio

- **`secretary` é a instância da plataforma, não de um cliente.** Conectar nela é ato de operação, não
  de onboarding. Por isso a página é `/admin/conectar`, **fora** do fluxo comercial.
- **A página lê a chave do ambiente do servidor.** O erro de 02/12 (chave do `.env` local) não pode se
  repetir: nada de valor colado à mão, nada de credencial no frontend.
- **Só a `secretary`.** A página **nunca** lista nem conecta instâncias de clientes (`user-*`,
  `invite-*`). Expor isso permitiria trocar o WhatsApp de um cliente pagante.
- **Protegida por token de admin.** `ADMIN_TOKEN` no `.env`, comparado em tempo constante; sem token,
  `404` (não `401` — não confirmar que a rota existe).
- **Nunca expor o Evolution Manager.** O manager permite criar/apagar instâncias; a página fala com a
  API da Evolution por dentro da rede Docker.
- **Não guardar o QR em log.** O QR dá acesso total ao WhatsApp do número.
- **A conexão só é considerada boa quando `connectionState === 'open'`** e o backend recebeu o
  `connection.update`. Não basta o QR ter sido exibido.
- **Substitui o runbook manual** documentado em `DEPLOY-005` (túnel SSH), que continua válido como
  plano B se a página estiver fora.

## Critérios de aceite

- **CA-1** ✅ — A **API** (`GET /api/admin/conectar/*`) sem `ADMIN_TOKEN` valido shall responder
  **404** e nao revelar a existencia da rota. Prova em producao (05/12/2026): sem header e com
  token errado -> `404 {"error":"Not found"}`.
  **Alcance ajustado:** a **pagina** `/admin/conectar` responde 200 porque e um shell de
  cliente (Next.js). Validar o token no servidor da pagina exigiria o frontend conhecer o
  `ADMIN_TOKEN` (que nao deve sair do backend) ou um `fetch` server-side para a API interna a
  cada request. A barreira de acesso e a API, que e onde o segredo vive; o HTML da pagina nao
  contem QR, token nem nome de chunk interno (verificado por `grep`).
- **CA-2** — Com token válido, a página shall exibir o QR da instância `secretary`, renovando
  automaticamente enquanto o estado for `connecting`.
  prova: `manual:abrir /admin/conectar?token=... e ver o QR`
- **CA-3** — A página shall mostrar o estado atual (`connecting` / `open` / `close`) e o número
  conectado (quando `open`), sem exigir upload de credencial.
  prova: `manual:estado visível antes e depois do scan`
- **CA-4** — A página shall **nunca** listar, exibir ou permitir conectar instâncias cujo nome comece
  com `user-` ou `invite-`.
  prova: `unit:teste do service garantindo filtro por MONITOR_INSTANCE`
- **CA-5** — O token shall ser comparado em tempo constante (`crypto.timingSafeEqual`) e nunca
  aparecer em log ou em resposta.
  prova: `unit:test/service recusa token errado sem vazar o esperado`
- **CA-6** — Após o scan, o backend shall receber `connection.update` e registrar a conexão em log
  estruturado (`instance`, `state`, `number`).
  prova: `manual:docker compose logs backend | grep connection.update`
- **CA-7** — O QR shall **não** ser escrito em log, arquivo ou resposta de erro.
  prova: `manual:grep -rc 'base64' logs/` (0 em linha de log)
- **CA-8** — A rota shall ter rate limit próprio (ex.: 10 req/min por IP) para não virar alvo de
  brute force do `ADMIN_TOKEN`.
  prova: `unit:test/service usa o rate limiter`

## Não-objetivos

- Não substitui o `/conectar?code=` do cliente final (fluxo comercial intacto).
- Não é painel de administração geral — é uma única ação, conectar a `secretary`.
- Não gerencia múltiplas instâncias da plataforma.
- Não expõe o Evolution Manager nem publica a porta 8080 no host.
- Não muda o `.env` nem reinicia a Evolution.
- **Não é pré-requisito do go-live** — o túnel SSH (DEPLOY-005) resolve hoje.
