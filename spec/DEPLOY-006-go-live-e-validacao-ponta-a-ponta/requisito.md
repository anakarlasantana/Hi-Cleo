---
id: DEPLOY-006
titulo: Go-live e validacao ponta a ponta
persona: operadora
prioridade: CRITICA
origem: "02/12/2026 o Hi Cleo nunca subiu em producao. As specs DEPLOY-001..005 cobrem infra, memoria, dominio, env e integracoes isoladamente; falta a prova de que a jornada comercial inteira funciona junta — landing -> checkout -> webhook -> ativacao -> onboarding -> QR -> Cleo respondendo — no dominio real, com o Affiliate intacto ao lado."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **provar a jornada completa de um cliente real no domínio de produção**, para
saber que consigo vender sem descobrir um elo quebrado depois do dinheiro entrar.

## Regras de negócio

- **A prova é a jornada, não o healthcheck.** `/health` respondendo não significa que o cliente
  consegue comprar.
- **Validar com o domínio real** (`https://hicleo.com.br`). O fallback `sslip.io` serve para
  pré-validar, mas o go-live é no domínio.
- **O Affiliate precisa continuar no ar e publicando** durante e depois da validação.
- **Ordem importa:** validar de baixo para cima (infra → API → pagamento → WhatsApp). Se a base falha,
  não faz sentido testar o topo.
- **Todo passo tem prova executável.** Nenhum "deve estar ok" sem comando que mostre o resultado.
- **Nunca validar envio de WhatsApp com o grupo de ofertas do Affiliate.** São sistemas separados.

## Critérios de aceite

- **CA-1** — `https://hicleo.com.br` shall servir a landing page com **200** e conteúdo real (hero e
  tabela de planos), e `http://` shall redirecionar para `https://`.
  prova: `manual:curl -sI https://hicleo.com.br | head -1 && curl -s https://hicleo.com.br | grep -c 'R\$ 89'`
- **CA-2** — `/api/activation/plans` shall responder **200** com os 3 planos em ordem (Solo, Equipe,
  Empresa) pela **mesma origem** do site.
  prova: `manual:curl -s https://hicleo.com.br/api/activation/plans | head -c 300`
- **CA-3** — O checkout shall abrir em `/checkout`, exibir PIX e cartão, e **não** registrar erro de
  CORS ou 404 de `/api/api/...` no console do navegador.
  prova: `manual:DevTools → Network (nenhuma request falha em /api/*)`
- **CA-4** — Um pagamento PIX real (valor mínimo) shall: (a) chegar ao webhook, (b) criar o `user`,
  (c) gerar o `activation_code`, (d) redirecionar para `/ativacao`.
  prova: `manual:select code,user_id,created_at from activation_codes order by created_at desc limit 1`
- **CA-5** — O onboarding pelo WhatsApp shall completar as perguntas e a Cleo shall orientar a voltar
  para a tela de conexão.
  prova: `manual:conversa no WhatsApp da Cleo (print)`
- **CA-6** — O QR Code shall aparecer em `/conectar` (SSE funcionando) e, após o scan, a página shall
  mostrar o estado conectado.
  prova: `manual:tela /conectar antes e depois do scan`
- **CA-7** — A Cleo shall **responder** a uma mensagem de um cliente final no número conectado,
  provando a cadeia Evolution → webhook interno → IA → resposta.
  prova: `manual:mensagem de outro número + resposta recebida`
- **CA-8** — O Affiliate shall continuar publicando: `/go` redireciona e o `servidor.js` segue em
  `:3000`; nenhuma regressão de OFERTAS.
  prova: `manual:curl -sI https://147-15-55-124.sslip.io/go | head -1 && ss -ltnp | grep :3000`
- **CA-9** — A memória em regime shall ficar **abaixo de 6 GB** com as duas stacks no ar, sem swap em
  uso ativo e sem reinício de container por OOM.
  prova: `manual:free -h && docker compose ps && dmesg | grep -ci 'killed process'`
- **CA-10** — O log do backend shall **não** conter `localhost`, `host.docker.internal` nem `ECONNREFUSED`
  após a jornada.
  prova: `manual:docker compose logs backend | grep -cE 'localhost|host.docker.internal|ECONNREFUSED'` (0)

## Não-objetivos

- Não substitui testes automatizados de produto (`tests/e2e-quality`).
- Não valida múltiplos planos nem fluxo de convite de colaborador (fica para o beta com clientes).
- Não mede performance sob carga.
- Não cobrir cancelamento/estorno (fluxo já existente e testado em outro lugar).
- Não valida o Instagram do Affiliate além do `/go`.
