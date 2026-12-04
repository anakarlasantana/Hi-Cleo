# Desenho — DEPLOY-005

## Os dois elos que faltam para vender

```
[cliente] --cartao--> [frontend] --token--> [MP]        <- elo 1: PUBLIC KEY
                                |
                                v
                          [backend] --order--> [MP]
                                ^
                                |  webhook (painel MP)   <- elo 2: URL no painel
                          [activation_code]

[cliente] --WhatsApp--> [Evolution secretary] --webhook interno--> [backend]   <- elo 3: QR
```

Falta o elo 1 (public key vazia) e o elo 2 (webhook não registrado). O elo 3 é só escanear o QR.

## Elo 1 — Mercado Pago no cartão

```ts
// frontend/lib/mercadopago.ts
const MERCADO_PAGO_PUBLIC_KEY = process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY || ""
if (!initialized && MERCADO_PAGO_PUBLIC_KEY) {
  initMercadoPago(MERCADO_PAGO_PUBLIC_KEY)
}
```

Com a chave vazia, `initMercadoPago` **nunca roda** e `createCardToken()` falha — o formulário de
cartão fica inoperante. O PIX passa porque o QR é gerado no backend com o access token.

**Onde pegar (painel MP → Suas integrações → sua aplicação → Credenciais de produção):**

| Campo | Variável | Prefixo |
| :--- | :--- | :--- |
| Public Key | `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` | `APP_USR-` |
| Access Token | `MERCADO_PAGO_ACCESS_TOKEN` | `APP_USR-` |
| Secret (webhook) | `MERCADO_PAGO_WEBHOOK_SECRET` | — |

> ⚠️ A public key é **build-time**. Definir no `.env` e **rebuildar o frontend**.

## Elo 2 — Webhook no painel do Mercado Pago

O código **não registra** o webhook — ele só recebe e valida:

```ts
// mercadopago.adapter.ts
validateWebhookSignature(xSignature, xRequestId, dataId, secret) {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex')
  return expected === hash
}
```

**Configurar no painel MP:**

```
Suas integrações → <aplicação> → Webhooks → Adicionar
  URL de produção : https://hicleo.com.br/webhooks/mercadopago
  Eventos         : Pagamentos (payment)
  Assinatura      : copiar o "secret" para MERCADO_PAGO_WEBHOOK_SECRET
```

> **Se esquecer:** o cliente paga, o dinheiro entra, o `activation_code` **não nasce** e ele fica sem
> acesso. É o bug mais caro do go-live — o dinheiro já entrou.

### Por que o webhook do MP pode ser público (e o da Evolution não)

| Webhook | Autenticação | Pode passar pelo Cloudflare? |
| :--- | :--- | :--- |
| `/webhooks/mercadopago` | **HMAC** no header | ✅ sim |
| `/webhooks/evolution` | **IP interno** (`validateInternalOrigin`) | ❌ **não — 403** |

## Elo 3 — WhatsApp (`secretary`)

Não há passo de criação. No boot do backend:

```ts
// evolution-setup.ts
const status = await messaging.getStatus(instanceName);
await syncWebhook(messaging, log, instanceName, webhookUrl);   // idempotente
// se 404/400 -> createInstance com webhook já configurado
```

O humano só precisa:

1. Abrir `/admin/conectar?token=<ADMIN_TOKEN>` no computador — **para a Cleo** (instância `secretary`).
2. Escanear o QR com o **chip da Cleo** (WhatsApp → Dispositivos conectados).

> **DEPLOY-007:** antes disto era preciso `ssh -L 8080:<ip-do-container>:8080` + login
> no Evolution Manager, com a API Key copiada do `.env` do servidor. O IP do
> container muda a cada recriação, então o túnel quebrava sozinho depois de todo
> deploy. A rota `/admin/conectar` existe para substituir esse caminho — ver
> `spec/DEPLOY-007` e o runbook `docs/tecnico/conectar-a-cleo.md`.

Para um **usuário** (dono ou colaborador), o caminho continua sendo
`/conectar?code=<CODIGO>` ou `/conectar/convite?token=<TOKEN>`, cada um na sua
instância `user-<id>`.
3. Ver a página mudar para o estado conectado (SSE em `/api/**/qrcode/status`).

> O SSE depende de `flush_interval -1` no Caddy (DEPLOY-003 CA-3). Sem isso a tela fica em branco.

## Chip dedicado — já adquirido

| Item | Regra |
| :--- | :--- |
| Número | **exclusivo da Cleo** — nunca conversa pessoal |
| Recarga | manter ativo (pré-pago, ~R$15 a cada 2–3 meses) |
| Anti-ban | respeitar `WA_RATE_LIMIT_PER_HOUR=25` / `PER_DAY=200` |
| Warm-up | número novo: começar com volume baixo nos primeiros 10 dias |

## Achado de produção (02/12/2026) — o webhook da Evolution nunca envia `x-webhook-secret`

O backend valida o header em `webhooks.controller.ts:99-106`:

```ts
if (env.EVOLUTION_WEBHOOK_SECRET) {
  const receivedSecret = req.headers['x-webhook-secret'] as string;
  if (receivedSecret !== env.EVOLUTION_WEBHOOK_SECRET) {
    log.warn({ ip: req.ip }, 'webhook Evolution rejeitado: secret inválido');
    res.status(401).json({ error: 'Não autorizado' });
```

Mas o adapter **não configura esse header** na instância:

```ts
// evolution-api.adapter.ts — setWebhook()
await this.api.post(`/webhook/set/${instance}`, {
  webhook: {
    enabled: true,
    url: options.url,
    events: [...],
    byEvents: false,
    base64: false,
    // ❌ falta `headers: { 'x-webhook-secret': ... }`
  },
});
```

**Resultado em produção:** todo webhook da Evolution responde **401** e a Cleo nunca recebe mensagem.

```
hicleo-backend | module:"webhook" ip:"::ffff:172.18.0.6"
                msg:"webhook Evolution rejeitado: secret inválido"
hicleo-evolution-api | AxiosError: Request failed with status code 401
                       url: 'http://backend:3001/webhooks/evolution'
```

### Três saídas (escolher uma)

| Opção | Efeito | Quando usar |
| :--- | :--- | :--- |
| **A. Deixar `EVOLUTION_WEBHOOK_SECRET` vazio** | a validação de secret é pulada; resta a proteção por IP (`validateInternalOrigin`) | **imediato**, sem mudar código |
| **B. Passar `headers` no adapter** | `setWebhook` e `createInstance` enviam `x-webhook-secret` | correção correta |
| C. Configurar `headers` na mão na instância | funciona até o próximo `ensureEvolutionInstance`, que re-sincroniza e apaga | só para teste |

> **Estado atual do deploy:** opção **A** (secret vazio). A defesa em profundidade continua existindo
> porque `validateInternalOrigin` só aceita `172.*/10.*/127.*` — o webhook **não** é alcançável de fora.
> A opção **B** é recomendada antes de produção com clientes reais.

### Correção (opção B)

```ts
// evolution-api.adapter.ts
async setWebhook(instance: string, options: WebhookOptions): Promise<void> {
  await this.api.post(`/webhook/set/${instance}`, {
    webhook: {
      enabled: true,
      url: options.url,
      events: options.events || ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
      byEvents: false,
      base64: false,
      ...(options.secret ? { headers: { 'x-webhook-secret': options.secret } } : {}),
    },
  });
}
```

E `createInstance` precisa do mesmo `headers`, senão a instância nasce sem ele.

## Achado de produção (02/12/2026) — `messages.upsert` da Evolution v2 nunca era processado

**O bug mais grave encontrado no go-live.** A Cleo conectava, o webhook respondia `200`, e **nenhuma
mensagem era processada**.

```
hicleo-backend | TypeError: Cannot read properties of undefined (reading 'remoteJid')
               |   at webhooks.controller.js:108
```

### Causa

A Evolution v2, com `byEvents: false` (a configuração do compose), envia as mensagens em
**`data.messages[]`** — um array. O controller lia **`data.key`**, que só existe no formato legado
(onde `data` é a própria mensagem):

```ts
// ANTES — quebrava com o payload v2
const { data } = payload;
if (data.key.remoteJid.endsWith('@g.us')) return;   // data.key === undefined
```

Como o `res.status(200)` já havia sido enviado antes do `try`, a Evolution **considerava entregue e não
retentava**. O sintoma para o operador era só "a Cleo não responde" — sem erro visível.

### Correção

Normalizar antes de processar, aceitando os dois formatos:

```ts
function normalizarMensagens(data): MensagemEvolution[] {
  if (Array.isArray(data.messages)) return data.messages.filter(Boolean);  // v2
  if (data.key) return [data as unknown as MensagemEvolution];             // legado
  return [];
}
```

E extrair `processarMensagemRecebida(payload, msg)` para o loop reusar a mesma regra
(grupo/fromMe/tipo de mensagem) em cada item.

### Prova

| Evidência | Antes | Depois |
| :--- | :--- | :--- |
| `Cannot read properties of undefined (reading 'remoteJid')` | em **toda** mensagem | **0** ocorrências |
| Mensagem chega ao `messageProcessor` | nunca | ✅ |
| IA gera resposta | nunca | ✅ |
| `safeSend` tenta enviar | nunca | ✅ (`400` só com número fictício) |
| Testes `webhooks.controller.test.ts` | 8 | **13** (5 novos cobrindo v2, array múltiplo, legado, grupo, vazio) |
| Suíte completa | 272 | **272 verdes** |

**Prova em produção (02/12, 20:12:09 → 20:12:10):**

```
20:12:09  module:"webhook"    phone:"5585*******47"  textLength:13
                              msg:"mensagem recebida"
20:12:09  module:"queue"      jobId:"5585991870847-1796242329777"
                              msg:"job enfileirado"
20:12:10  module:"processor"  durationMs:708
                              msg:"mensagem processada com sucesso"
20:12:10  module:"worker"     jobId:"5585991870847-1796242329777"
                              msg:"job concluído"
```

Recebeu → enfileirou → processou (708 ms) → concluiu. **Antes desta correção nenhuma dessas linhas
existia.**

> ⚠️ **Para ver essas linhas é obrigatório `LOG_LEVEL=info`** (DEPLOY-004 CA-10). Com `warn` o caminho
> feliz não gera log nenhum e o fluxo parece quebrado.

> ⚠️ **Lição para o go-live:** `200` no webhook não prova que a mensagem foi tratada. O `res.status(200)`
> vem **antes** do `try` (correto, para a Evolution não ficar em retry infinito), então qualquer exceção
> no processamento é silenciosa para quem chamou. **Só o teste com mensagem real** revela o problema —
> e é exatamente o que o DEPLOY-006 CA-7 exige.

## Ordem de execução

```
1. Painel MP -> copiar Public Key + Access Token + Secret
2. .env -> preencher os 3 campos
3. REBUILD do frontend (public key e build-time)
4. docker compose up -d
5. Painel MP -> registrar webhook https://hicleo.com.br/webhooks/mercadopago
6. Pagamento de teste PIX   -> conferir activation_code no banco
7. Pagamento de teste cartao-> conferir tokenizacao
8. /conectar -> escanear QR com o chip da Cleo
9. Mandar uma mensagem para a Cleo -> conferir webhook no log
```

## Decisões e por quês

- **Testar PIX antes do cartão:** o PIX não depende da public key; se o PIX falha, o problema é
  access token ou webhook — isolar um de cada vez.
- **Registrar o webhook só depois do `up`:** a URL precisa existir e responder antes do MP começar a
  entregar; registrar antes gera fila de falhas no painel.
- **Não criar a instância na mão:** o `ensureEvolutionInstance` já é idempotente e re-sincroniza o
  webhook, resolvendo o bug histórico de instância com URL velha (`ENOTFOUND api.hicleo.com.br`).
- **`EVOLUTION_WEBHOOK_SECRET` opcional:** se vazio, não valida header; se preenchido, precisa casar
  com os headers da instância, senão 401 em tudo.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` vazia → cartão morto | CA-1 (grep no bundle por `APP_USR-`) |
| Webhook MP não registrado → paga e não ativa | CA-3 + CA-4 (pix de teste gera código) |
| `EVOLUTION_WEBHOOK_SECRET` divergente → 401 geral | CA-8 |
| QR não aparece na tela | `flush_interval -1` no Caddy (DEPLOY-003) |
| Instância com webhook antigo | `ensureEvolutionInstance` re-sincroniza no boot |
| Número novo banido por volume | warm-up + `WA_RATE_LIMIT_*` de `whatsapp-anti-ban.md` |
| Credencial de teste em produção | CA-2 exige prefixo `APP_USR-` |
