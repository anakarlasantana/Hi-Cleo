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

---

## BUG-012 · Follow-up nunca acompanha clientes (`follow_ups = 0`)

**Status:** **CORRIGIDO** em 05/12/2026 — `or(isNull(...), lt(...))` na varredura e mapper explícito no follow-up. Ver `spec/FIX-005`.

**Prioridade:** CRÍTICA (é a proposta central do produto: "não perca cliente por esquecimento")

### Sintoma

```sql
select count(*) from follow_ups;  -- 0
select phone, name, status, last_interaction from leads;
-- 558591870847 | Seu Nome | new | NULL
```

O dono relata "a Cleo não está acompanhando meus clientes".

### Causa (dupla)

```ts
// follow-up.repository.ts:51
and(
  eq(leads.userId, userId),
  lt(leads.lastInteraction, threshold),   // ← NULL nunca casa
  inArray(leads.status, ['new', 'hot']),
)
```

Em SQL, `NULL < timestamp` avalia como **NULL, não TRUE** — o `WHERE` descarta a linha.
**Todo lead sem `last_interaction` fica invisível para o acompanhamento**, e é exatamente o
estado de um lead recém-criado (onboarding, primeira mensagem).

Na mesma função:

```ts
to return data as unknown as Lead[];
```

Mesmo que a query trouxesse linhas, `last_interaction`/`user_id` chegariam `undefined` —
mesma classe do FIX-001.

### Correção

`or(isNull(leads.lastInteraction), lt(leads.lastInteraction, threshold))` + mapper `toLead()`.

---

## BUG-013 · O dono vira lead dele mesmo

**Status:** **CORRIGIDO** em 05/12/2026 — `semContatosDaPlataforma()` nas 5 listagens. Ver `spec/FIX-006`.

```ts
// message.processor.ts:266
const ownerLead = await leadService.findOrCreate(user.id, phone, user.name || 'Dono');
```

Toda mensagem do dono para a Cleo cria um `lead` com o **próprio número dele**.

### Impacto

- A lista de "meus clientes" mostra a própria dona.
- Com o BUG-012 corrigido, a Cleo passaria a **alertar sobre o dono** como cliente sem resposta.

### Correção

Não criar lead quando `phone === user.phone`; a resposta ainda é persistida (histórico do dono
não é lista de cliente).

---

## BUG-014 · 12 casts `as unknown as` restantes no backend

**Status:** **CORRIGIDO** em 05/12/2026 — todos os mappers explícitos; `grep 'as unknown as'` fora de comentários e testes = **0**. Três campos `text` passaram a ser validados (`step`, `status`, `data`). Ver `spec/FIX-007`.

```
cancellation.repository.ts → 5  (Cancellation, UserSubscription)
invites.repository.ts      → 3  (Invite, Invite[])
follow-up.repository.ts    → 1  (Lead[])
```

O `.harness/instructions.md` proíbe o cast. Cada ocorrência pode estar entregando campos
camelCase como `undefined` em um port que espera snake_case — e o defeito só aparece no
comportamento, nunca no TypeScript.

---

## BUG-015 · Onboarding grava o negocio errado

**Status:** **CORRIGIDO** em 05/12/2026 — onboarding grava `name`/`type`/`services` separados. Ver `spec/FIX-008`.

```sql
select name, type, services from businesses;
-- "Engenheira de software" | "" | "Engenheira de software"
```

`name` recebeu a **profissão**, `services` duplicou o mesmo valor e `type` ficou vazio.
O dono declarou "Engenheira de software" como negócio e o sistema não separou nome do negócio,
tipo e serviços.

---

## BUG-016 · Sessão dessincronizada derruba o atendimento sem sinal

**Detectado:** 05/12/2026, conta `santanaanakala@gmail.com`.

```
Evolution:  user-6c882991... | open
Banco:      status = disconnected   (connected_at 13:09:24, disconnected_at 13:10:00)
```

`findByInstance` filtra `status='active'`; `if (!session) return` descartava **toda** mensagem de
cliente. O `connection-monitor` só sabia marcar queda — nunca reativar. Um `connection.update:open`
perdido num restart deixava a sessão órfã **para sempre**.

**Status:** **CORRIGIDO** em 05/12/2026 — `decidirReconciliacao()` bidirecional + `listAllSessions()`.
Ver `spec/FIX-009`.

---

## BUG-017 · `getStatus` devolvia `'close'` para instância aberta

**Detectado:** 05/12/2026, ao investigar por que a sessão seguia caindo.

```ts
return response.data.state || 'close';   // a v2 responde { instance: { state } }
```

O estado está em `data.instance.state`. `data.state` era `undefined` → **`'close'` sempre**. O monitor
marcava queda a cada ciclo, o FIX-009 não conseguia reativar (a fonte dizia que estava fechada) e o
resultado era "a Cleo não responde" — a causa raiz de toda a cascata.

**Status:** **CORRIGIDO** em 05/12/2026 — lê `data.instance?.state ?? data.state`.

---

## BUG-018 · Cleo entra em loop com a saudação automática do WhatsApp

**Detectado:** 05/12/2026.

```
14:07:39 inbound  "Olá! 😊 Sou a assistente de Seu Nome..."
14:07:40 outbound "Não entendi bem. Pode reformular?"
14:07:43 inbound  (mesma saudação)
```

Dois robôs conversando. Cada volta custava uma chamada de IA (~8,7 s) e inundava o número. O FIX-014
cobriu o caminho do cliente; o **FIX-017** cobriu o caminho do dono, onde o loop efetivamente ocorria.

**Status:** **CORRIGIDO** em 05/12/2026 — `loop-guard.ts` + `avaliarGuardaDeLoop()` nos dois caminhos.
Prova: mensagem silenciada em **48 ms** (antes 8.734 ms).

---

## BUG-019 · A própria Cleo era cadastrada como cliente

**Detectado:** 05/12/2026 — lead `558597914065` "Cleo - Secretária virtual".

Quando a Cleo avisa o dono, o WhatsApp entrega em todos os dispositivos e a instância conectada do
dono enxerga o número da Cleo como remetente. Com o FIX-011 corrigido, ela apareceria em `no_reply`
como cliente esperando retorno — e a Cleo responderia à própria notificação.

**Status:** **CORRIGIDO** em 05/12/2026 — guard de remetente + `semContatosDaPlataforma()`.
Ver `spec/FIX-012`.

---

## BUG-020 · Lead com `last_interaction` NULL invisível para "sem resposta"

**Detectado:** 05/12/2026 — lead `558591870847` com `last_interaction = NULL` nunca aparecia, e a
Cleo respondia "tudo em dia" com conversa pendente.

`NULL < timestamp` avalia como NULL, não TRUE — o `WHERE` descarta a linha. Mesma classe do BUG-012,
que corrigiu o follow-up e não esta query.

**Status:** **CORRIGIDO** em 05/12/2026 — `or(isNull(...), lt(created_at))`. Ver `spec/FIX-011`.

---

## BUG-021 · Mensagem inbound do dono não é persistida durante o onboarding

**Detectado:** 05/12/2026, no levantamento do FIX-017 e da FEAT-001.

`handleSecretaryMessage` (message.processor.ts) só salva o inbound do dono **depois** do bloco
de onboarding:

```ts
const onboardingComplete = await onboardingService.isComplete(user.id);
if (!onboardingComplete) {
  const response = await onboardingService.processMessage(user.id, messageText, pushName);
  await respond(response, ownerLead.id);   // salva só a RESPOSTA (outbound)
  return;                                  // ← sai antes do save abaixo
}

// Salvar mensagem inbound do dono          ← linha 383: só alcançada com onboarding completo
await messageRepo.save(ownerLead.id, text, 'inbound');
```

### Impacto

| Consequência | Efeito |
| :--- | :--- |
| Histórico do dono é **unilateral** durante o onboarding | o dono não vê o que escreveu; auditoria incompleta |
| A guarda de **repetição** do FIX-017 não tem histórico inbound nessa fase | só `pareceAutoResposta` atua; repetição passa |
| `recentOwnerHistory` (contexto da IA) fica sem as falas do dono | a Cleo responde sem lembrar do que foi dito por ela |

`pareceAutoResposta` **é** suficiente para o loop observado (o texto é sempre a mesma saudação), então
não houve regressão — mas a lacuna é real e bloqueia a FEAT-001, que exige "persistir antes de silenciar".

**Status:** **CORRIGIDO** em 05/12/2026 — inbound persistido antes do bloco de onboarding. Ver `spec/FIX-018`.
