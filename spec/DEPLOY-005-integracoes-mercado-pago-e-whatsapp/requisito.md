---
id: DEPLOY-005
titulo: Integracoes Mercado Pago e WhatsApp
persona: operadora
prioridade: CRITICA
origem: "02/12/2026 o .env tem MERCADO_PAGO_ACCESS_TOKEN=APP_USR-... (producao) mas NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY esta VAZIO — sem ela createCardToken() do @mercadopago/sdk-react nao inicializa e o cartao nao funciona (so PIX). O webhook do MP e configurado no painel, nao no codigo: sem ele o cliente paga e nunca recebe activation_code. O chip da Cleo ja existe; a instancia 'secretary' e criada sozinha por ensureEvolutionInstance() no boot."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **receber pagamento por PIX e cartão e ter a Cleo conectada ao WhatsApp real**,
para o cliente conseguir comprar, ativar e usar o serviço sem intervenção manual minha.

## Regras de negócio

- **A public key é obrigatória para o cartão.** `createCardToken()` (`frontend/lib/mercadopago.ts`)
  devolve erro sem ela; hoje o checkout só funcionaria com PIX.
- **O webhook do Mercado Pago é configurado no painel, não no código.** O backend apenas recebe em
  `/webhooks/mercadopago` e valida **HMAC** (`validateWebhookSignature`). Sem a URL no painel, o
  dinheiro entra e o `activation_code` **nunca é gerado**.
- **O webhook do MP é o único endpoint público** — ele usa HMAC, não IP, então pode vir pelo Cloudflare.
  O webhook da **Evolution** continua interno (`validateInternalOrigin`).
- **A instância `secretary` não é criada à mão.** `ensureEvolutionInstance()` roda no boot do backend,
  cria se não existir e **re-sincroniza o webhook** de forma idempotente. O humano só **escaneia o QR**.
- **O chip já existe e é dedicado.** Nunca usar o número para conversa pessoal (regra de produto).
- **`EVOLUTION_WEBHOOK_SECRET` precisa ser consistente.** Se definido no `.env`, tem que estar igual
  nos headers da instância — senão **todos** os webhooks respondem 401.
- **O token do MP é de produção (`APP_USR-`).** Não usar credencial de teste em produção.

## Critérios de aceite

- **CA-1** — `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` shall estar preenchida com a chave **de produção**
  (`APP_USR-...`) e o valor shall estar embutido no bundle do frontend.
  prova: `manual:docker exec hicleo-frontend sh -c "grep -ro 'APP_USR-' /app/.next | head -1"`
- **CA-2** — `MERCADO_PAGO_ACCESS_TOKEN` shall ser `APP_USR-...` (produção) e
  `MERCADO_PAGO_WEBHOOK_SECRET` shall estar preenchido.
  prova: `manual:grep -E '^MERCADO_PAGO_(ACCESS_TOKEN|WEBHOOK_SECRET)=.+' .env`
- **CA-3** — O webhook shall estar registrado no painel do Mercado Pago apontando para
  `https://hicleo.com.br/webhooks/mercadopago`, com o evento de pagamento habilitado.
  prova: `manual:painel MP → Webhooks (print do registro ativo)`
- **CA-4** — Um pagamento PIX de teste shall gerar `activation_code` no banco, provando a cadeia
  pagamento → webhook → user → código.
  prova: `manual:psql -c "select code, used from activation_codes order by created_at desc limit 3"`
- **CA-5** — Um pagamento por **cartão** de teste shall concluir (prova da public key + tokenização),
  com `payment_id` e status aprovado.
  prova: `manual:log do checkout + GET /order no MP`
- **CA-6** — A instância `secretary` shall existir na Evolution com status `open` (conectada) após o
  QR ser escaneado, e `/api/activation/slots/:code` shall refletir a conexão.
  prova: `manual:curl -H "apikey: $EVOLUTION_API_KEY" http://127.0.0.1:<evo>/instance/fetchInstances`
- **CA-7** — O webhook da Evolution shall continuar apontando para a URL **interna**
  (`http://backend:3001/webhooks/evolution`), e o backend shall registrar webhook recebido (log)
  quando uma mensagem chega ao número da Cleo.
  prova: `manual:docker compose logs backend | grep -i 'webhook'`
- **CA-8** — Se `EVOLUTION_WEBHOOK_SECRET` estiver preenchido, ele shall ser idêntico ao configurado
  nos headers da instância; nenhum webhook shall retornar 401.
  prova: `manual:docker compose logs backend | grep -c '401'` (deve ser zero)
- **CA-9** — O adapter shall enviar `x-webhook-secret` em `setWebhook` **e** `createInstance` quando o
  secret estiver configurado. Hoje **não envia** (`evolution-api.adapter.ts:76-84`), o que faz todo
  webhook responder **401** e a Cleo ficar muda. Enquanto o código não for corrigido, o `.env` shall
  manter `EVOLUTION_WEBHOOK_SECRET` **vazio** (a proteção por IP continua ativa em
  `validateInternalOrigin`).
  prova: `manual:grep -c 'x-webhook-secret' backend/src/modules/evolution/evolution-api.adapter.ts` (>0 após a correção)
- **CA-10** — O webhook `messages.upsert` shall processar **os dois formatos** de payload da Evolution:
  v2 (`data.messages[]`, array) e legado (`data.key`, objeto). Com o payload v2 o sistema shall
  enfileirar a mensagem e gerar resposta — antes de 02/12 toda mensagem falhava com
  `Cannot read properties of undefined (reading 'remoteJid')` e a Cleo ficava muda, com `200` na
  resposta (a Evolution nem retentava).
  prova: `unit:src/modules/webhooks/webhooks.controller.test.ts` (13 testes, incl. os 5 de formato)
- **CA-11** — Toda cobrança de **cartão** shall enviar o **Device ID** do navegador no header
  `X-meli-session-id` ao Mercado Pago. Sem ele o cartão falha com `processing_error` (o PIX não é
  afetado, por não passar por antifraude). O Device ID shall ser lido no browser
  (`window.MP_DEVICE_SESSION_ID`), repassado ao backend e **repassado pelo backend** ao MP — ter o SDK
  instalado **não** prova o repasse.
  prova: `unit:src/modules/payment/mercadopago.adapter.test.ts` (5 testes) + `manual:grep -rn 'meli-session' backend/src frontend/lib frontend/services`
- **CA-12** — O CORS shall permitir o header `X-Meli-Session-Id` em `allowedHeaders`; sem isso o
  preflight do navegador bloqueia a cobrança de cartão antes de sair da página.
  prova: `manual:curl -X OPTIONS ... -H 'Access-Control-Request-Headers: x-meli-session-id' -I | grep -i allow-headers`
- **CA-13** — Erro do Mercado Pago shall virar **HTTP 400/502 com mensagem acionável**, nunca
  `500 "Erro ao processar. Tente novamente"`. Cartão recusado é resposta válida do MP, e "tente
  novamente" faz o cliente retentar com o mesmo cartão que não vai passar.
  prova: `unit:payment.controller` (mapeamento por motivo) + `manual:POST /api/payments com token inválido → 400`

## Não-objetivos

- Não implementa nova forma de pagamento (boleto, Open Finance).
- Não cria a instância da Evolution na mão — o boot faz.
- Não muda regras anti-ban (`WA_RATE_LIMIT_*`) nem a fila do BullMQ.
- Não configura e-mail de recibo.
- Não trata estorno/chargeback (fluxo de `cancellation` já existe).
