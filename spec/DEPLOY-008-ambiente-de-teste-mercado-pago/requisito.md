---
id: DEPLOY-008
titulo: Ambiente de teste isolado para o Mercado Pago
persona: operadora
prioridade: ALTA
origem: "02/12/2026 teste do checkout com cartao devolveu 422 'unprocessable_content'. O cartao foi tokenizado com sucesso (token 1527f585b1c3f4bf660df74482e81eef) — a Public Key esta certa. A causa e o cartao de teste rodando contra credencial de PRODUCAO (APP_USR- da conta real, user_id 3464172051): BIN de teste nao existe em producao. PIX funciona com a mesma credencial porque PIX de producao e valido. Ver docs/tecnico/bugs-producao.md BUG-001."
estado: em-revisao
legacy: true
---

## História

Como operadora, quero **testar o checkout de cartão sem arriscar a conta de produção** — alternando
para as credenciais de sandbox de forma explícita e reversível — para validar o fluxo inteiro antes de
vender, e voltar para produção com um comando.

## Regras de negócio

- **Cartão de teste só existe no sandbox.** Nenhum cartão `5031`/`5480` funciona com token de
  produção. O sintoma é `422 unprocessable_content`, que **não** diz "cartão de teste".
- **PIX funciona nos dois mundos.** Ele foi validado em produção e continua válido — não precisa de
  sandbox para testar PIX.
- **Trocar de ambiente é trocar 3 variáveis, não o código.** A mesma imagem serve sandbox e produção.
- **O ambiente de teste nunca pode apontar para dados de produção.** Em sandbox, e-mails de comprador
  terminam em `@testuser.com` e o user criado é descartável.
- **A volta para produção é o caminho crítico.** Um teste esquecido em sandbox = venda real não
  processada. O script de troca precisa guardar e restaurar as credenciais de produção.
- **Segredos de sandbox também são segredos.** Vão para o `.env` (gitignored), nunca para o repo.
- **A troca exige rebuild do frontend** — a Public Key é build-time.

## Critérios de aceite

- **CA-1** — O script de troca shall alternar entre `sandbox` e `production` com um argumento, e
  **guardar** as credenciais anteriores em `.env.creds.<ambiente>.<carimbo>` antes de sobrescrever.
  prova: `unit:test/scripts/trocar-mp.test.sh`
- **CA-2** — As 3 variáveis shall ser trocadas juntas: `MERCADO_PAGO_ACCESS_TOKEN`,
  `MERCADO_PAGO_WEBHOOK_SECRET`, `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY`. Trocar uma sem as outras
  produz erro confuso (token de teste + public key de produção).
  prova: `unit:test/scripts/trocar-mp.test.sh`
- **CA-3** — O script shall avisar em voz alta quando o `.env` ativo for sandbox, e o `/checkout` shall
  exibir o aviso visualmente (para ninguém vender em sandbox por engano).
  prova: `manual:bash scripts/trocar-mp.sh status`
- **CA-4** — Em sandbox, um cartão de teste aprovado (`5480 8328 0103 3311`, titular `APRO`, e-mail
  `@testuser.com`) shall concluir a order com `status: processed`.
  prova: `manual:POST /api/payments com token de teste → status processed`
- **CA-5** — O cartão recusado (`titular OTHE`) shall produzir `rejected`, e o sistema shall **não**
  gerar `activation_code`.
  prova: `manual:select count(*) from activation_codes where payment_id=<order recusada>` (0)
- **CA-6** — O script shall recusar trocar para sandbox se `NODE_ENV=production` e
  `--force` não for passado (evita sandbox acidental em produção).
  prova: `unit:test/scripts/trocar-mp.test.sh`
- **CA-7** — `docs/tecnico/credenciais-teste-mercadopago.md` shall listar as contas de teste reais
  (seller, buyer, comprador 2) e a explicação do 422.
  prova: `manual:grep -c 'TESTUSER' docs/tecnico/credenciais-teste-mercadopago.md` (>0)
- **CA-8** — O roteiro de retorno shall reaplicar as credenciais de produção, rebuildar o frontend e
  provar com `GET /users/me` que o `user_id` voltou a ser o de produção.
  prova: `manual:docker exec hicleo-backend node -e 'fetch MP /users/me'`

## Não-objetivos

- Não cria contas de teste automaticamente (já existem; ver doc).
- Não separa bancos de dados por ambiente — o sandbox usa o mesmo Postgres local.
- Não muda o código de integração (o `createPayment` é o mesmo).
- Não corrige o BUG-001 por si só; ele **prova** se a causa é credencial ou contrato de API.
- Não testa PIX em sandbox (PIX já validado em produção).
