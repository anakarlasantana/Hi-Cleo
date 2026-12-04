# Bugs de produção — Hi Cleo

Registro do que **quebrou em teste real** e ainda não está resolvido. Cada item diz o sintoma exato,
a causa provável, o que já foi descartado e o próximo passo.

> Regra: bug entra aqui no mesmo momento em que é observado, com a evidência colada.
> Bug resolvido sai daqui (a correção vai para a spec correspondente).

---

## BUG-001 · Pagamento com cartão falha com `unprocessable_content` (MP 422)

**Status:** **causa identificada** em 02/12/2026 — `bin_not_found`: cartão de teste contra credencial de produção. Não é bug de código; correção é de processo (DEPLOY-008).

**Prioridade:** ALTA (bloqueia metade do checkout — PIX funciona, cartão não)

### Sintoma

```
[MercadoPago] createOrder error:
{"errors":[{"code":"unprocessable_content","message":"Unprocessable Entity"}]}
[Payment] Erro detalhado: {"errors":[{"code":"unprocessable_content","message":"Unprocessable Entity"}]}
{"level":50,"msg":"Erro ao criar pagamento"}
```

HTTP 422 do MP ao criar a **order** de cartão.

### O que o frontend fez (funcionou)

O cartão **foi tokenizado** com sucesso — `createCardToken()` retornou token:

```json
"payment_method": {
  "id": "visa",
  "type": "credit_card",
  "token": "1527f585b1c3f4bf660df74482e81eef",
  "installments": 1
}
```

Ou seja: **a Public Key está correta e o SDK funciona.** O problema está no que o **backend** envia.

### Causa mais provável

| # | Hipótese | Como confirmar |
| :-- | :--- | :--- |
| **1** | **Credencial de PRODUÇÃO com cartão de TESTE.** `5031 4332 1540 6351` só existe no sandbox. Em produção o MP não reconhece o BIN → 422. | repetir com credenciais `TEST-` e cartão de teste |
| 2 | `payer` sem `identification` (CPF) — a API de Orders pode exigir no `payer`, não só no token | enviar e repetir |
| 3 | `payment_method.id = "visa"` — talvez a API de Orders espere o meio (`"credit_card"`) no `id` | comparar com a doc de Orders |
| 4 | Falta `payer.first_name`/`last_name` com titular do cartão | conferir payload mínimo |

A hipótese **1** é a mais forte: o PIX funciona com a mesma credencial porque PIX de produção é
válido; **cartão de teste não**.

### O que já foi descartado

- ❌ Public Key errada — o token foi gerado
- ❌ SDK do frontend — `createCardToken` retornou token válido
- ❌ Credencial inválida — `GET /users/me` respondeu **200** (`user_id: 3464172051`)
- ❌ PIX — funciona (order `ORD01M8W7ZTTCPSR997T5DQAWA6RP` criada)

### ✅ Causa CONFIRMADA (02/12/2026, 20:51 UTC)

Reproduzido direto na API de Payments com a credencial de produção:

```
POST https://api.mercadopago.com/v1/payments
  token: 1527f585b1c3f4bf660df74482e81eef   (token de cartão gerado pelo frontend)
  payment_method_id: visa
  →

HTTP 400
{
  "message": "bin_not_found",
  "error": "bad_request",
  "status": 400,
  "cause": [{ "code": 10105, "description": "Bin not found" }]
}
```

**`bin_not_found` (code 10105)** = o BIN do cartão de teste **não existe na conta de produção**.

Portanto: **não é bug de código.** É o cartão de teste rodando contra credencial de produção.

| O que foi provado | Como |
| :--- | :--- |
| Public Key correta | `createCardToken()` devolveu token válido |
| Credencial de produção válida | `GET /users/me` → **200**, `user_id 3464172051` |
| Cartão rejeitado pelo **BIN** | `bin_not_found`, code 10105 |
| PIX funciona na mesma credencial | order `ORD01M8W7ZTTCPSR997T5DQAWA6RP` criada |

**Correção:** testar cartão em **sandbox** (DEPLOY-008). Em produção, o cartão do cliente real
funciona normalmente — o `bin_not_found` só acontece com número de teste.

### Próximo passo

Reproduzir em **sandbox** com as credenciais de teste (ver
`docs/tecnico/credenciais-teste-mercadopago.md`) e comparar o mesmo body. Se em sandbox funcionar, a
causa é a hipótese 1 — correção de **processo**, não de código.

---

## BUG-006 · Cartão falha com `processing_error` porque o **Device ID nunca é enviado**

**Status:** **CORRIGIDO** em 04/12/2026 — Device ID no header `X-meli-session-id`.

**Prioridade:** CRÍTICA (bloqueava 100% das vendas por cartão)

### Sintoma

Order de cartão sempre falha, enquanto o PIX funciona na mesma conta e credencial:

```json
{"id":"ORD01M8W8ZC5EXAB7NS5FPB1DMBSK","status":"failed","total_paid_amount":"0.00",
 "transactions":{"payments":[{"status":"failed","status_detail":"processing_error",
   "payment_method":{"id":"visa","type":"credit_card"}}]}}
```

### Por que não era a conta, nem o payload

| Verificação | Resultado |
| :--- | :--- |
| `GET /v1/payment_methods` | **`credit_card` presente** (4 métodos) → não é exclusão de método |
| `payer.identification` (CPF) | presente no body enviado |
| Token do cartão | gerado pelo `createCardToken` |
| Credencial | `GET /users/me` → 200, `user_id 3464172051` |
| `processing_error` na tabela oficial | **NÃO está** na lista de recusas de cartão |

`processing_error` não é recusa do emissor (`bad_filled_card_data`, `high_risk`,
`rejected_by_issuer`...) — é **falha na avaliação antifraude**.

### A causa

O antifraude do Mercado Pago exige o **Device ID** do navegador no header
`X-meli-session-id`. O projeto tinha o SDK instalado (`@mercadopago/sdk-react`) mas
**nunca lia nem repassava** esse valor:

```
$ grep -rn 'meli-session-id\|getDeviceId' backend/src frontend/app frontend/lib frontend/services
(nenhum resultado)
```

PIX não usa esse header (é transferência bancária, sem análise de risco) — por isso
funcionava. Cartão, sem Device ID, cai em `processing_error`.

**Doc oficial (citação):**
> *"On the web, the Mercado Pago JS SDK obtains the Device ID by default. If you are
> not using it, follow the guide to collect the ID and send it in the `X-meli-session-id`
> header."*
>
> *"confirm that the Device ID is present in the request sent to the API, not only that
> the SDK or security script is installed. **An installed frontend SDK is not evidence
> that the backend forwarded the Device ID.**"*

### A correção (4 pontos)

| # | Arquivo | Mudança |
| :-- | :--- | :--- |
| 1 | `frontend/lib/mercadopago.ts` | `getDeviceId()`, `ensureDeviceIdScript()`, `waitForDeviceId()` — injeta o script `security/deviceid` e lê `window.MP_DEVICE_SESSION_ID` |
| 2 | `frontend/services/payment.service.ts` | `createCardPayment` envia o header `X-Meli-Session-Id` |
| 3 | `backend/src/shared/middleware/security.ts` | **CORS**: `X-Meli-Session-Id` em `allowedHeaders` — sem isso o preflight bloqueia |
| 4 | `backend/.../mercadopago.adapter.ts` | repassa `X-meli-session-id` para `POST /v1/orders` |

O `payment.controller.ts` lê o header, avisa em log quando um cartão chega sem ele, e passa
ao service → adapter.

### Prova

```
mercadopago.adapter.test.ts — 5 testes:
 ✓ envia X-meli-session-id quando o deviceId é informado
 ✓ omite o header quando não há deviceId (não quebra o PIX)
 ✓ mantém o idempotencyKey nos dois casos
 ✓ envia o CPF do titular em payer.identification
 ✓ não altera o payload de cartão (type/id/token/installments)

Suíte completa: 277/277 verdes
```

> ⚠️ **Lição:** ter o SDK no `package.json` não significa que a integração está completa.
> O Device ID precisa ser **lido no browser** e **repassado pelo backend** — são dois saltos,
> e um grep no código é a única prova de que o segundo aconteceu.

---

**Status:** **RESOLVIDO** em 02/12/2026 — `.env` com `LOG_LEVEL=info`; regra em DEPLOY-004 CA-10.

Com `warn`, `mensagem recebida` e `mensagem processada com sucesso` não apareciam e o fluxo parecia
quebrado. Registrado porque o erro volta em qualquer deploy "limpo".

---

## BUG-003 · Webhook da Evolution rejeita tudo com 401

**Status:** **RESOLVIDO** (workaround) em 02/12/2026 — `EVOLUTION_WEBHOOK_SECRET` vazio.

O adapter **não envia** `x-webhook-secret` (`evolution-api.adapter.ts:76-84`), mas o controller
**exige** quando o secret está preenchido (`webhooks.controller.ts:100-106`). Correção definitiva em
DEPLOY-005 CA-9.

---

## BUG-004 · `messages.upsert` da Evolution v2 nunca era processado

**Status:** **RESOLVIDO** em 02/12/2026 — `normalizarMensagens()` + 5 testes.

A Evolution v2 manda `data.messages[]`; o controller lia `data.key` e estourava
`Cannot read properties of undefined (reading 'remoteJid')`. A Cleo ficava muda com `200` na resposta.
