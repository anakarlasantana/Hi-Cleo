# Desenho — FIX-004

## O problema, medido em produção (04/12/2026)

Durante o onboarding real, 7 falhas em 30 minutos:

```json
{"level":40,"module":"ai-fallback","provider":"Groq",
 "err":{"type":"AuthenticationError","message":"401 Invalid API Key",
        "code":"invalid_api_key"},
 "msg":"Groq falhou, tentando próximo provider"}
```

Verificado direto do container:

| Provider | Chamada | Resultado |
| :--- | :--- | :--- |
| Groq | `GET api.groq.com/openai/v1/models` | ❌ **401** |
| Gemini | `GET generativelanguage.googleapis.com/v1beta/models` | ✅ **200** |

**O atendimento não parou** — o `AiFallbackAdapter` fez o trabalho dele e caiu para o Gemini. Mas:

- O fallback estava **morto** e ninguém sabia.
- O `limites-ia.md` assume a cadeia "Groq → DeepSeek → Gemini"; na prática havia **só Gemini**.
- Se o Gemini falhasse, a Cleo ficaria muda **sem nenhum sinal prévio**.

## Por que o sistema não avisou

| Onde | O que faltava |
| :--- | :--- |
| **Boot** | nenhum log de quais providers estavam configurados |
| **`/health`** | só checava `server`, `database` e `redis` — IA invisível |
| **Log de falha** | `level:40` (warn) correto, mas soterrado entre linhas do BullMQ |

## A solução

### `/health` passa a expor o status dos providers

```ts
const ai = {
  gemini: env.GEMINI_API_KEY ? 'configured' : 'absent',
  groq: env.GROQ_API_KEY ? 'configured' : 'absent',
  deepseek: env.DEEPSEEK_API_KEY ? 'configured' : 'absent',
};

res.json({ status, timestamp, env, checks, ai });
```

Resposta real após o deploy:

```json
{
  "status": "healthy",
  "checks": { "server": "ok", "database": "ok", "redis": "ok" },
  "ai": { "gemini": "configured", "groq": "configured", "deepseek": "absent" }
}
```

### Achado extra: `/health` nem chegava ao backend

Ao validar, o `curl /health` devolveu **404 HTML do Next.js**. A causa:

```caddyfile
@api path /api/* /webhooks/*      # ← /health não estava aqui
handle @api { reverse_proxy 127.0.0.1:3101 }
handle      { reverse_proxy 127.0.0.1:3100 }   # frontend pegava tudo
```

O `healthcheck` do Docker funcionava (usa `127.0.0.1:3001` por dentro), mas **monitoramento externo
não tinha como checar o backend**. Corrigido:

```diff
- @api path /api/* /webhooks/*
+ @api path /api/* /webhooks/* /health
```

## Decisões e por quês

- **Presença de chave, não chamada de rede:** um health check que chama 3 APIs externas adiciona
  latência e custa token toda vez que o monitor roda (a cada 30 s, num container). O health responde
  em microssegundos; a verificação real é operacional.
- **Nunca expor a chave:** só `configured`/`absent`. `/health` é público.
- **`absent` em vez de omitir:** saber que o DeepSeek não está configurado é informação útil ao
  operador — a doc recomenda DeepSeek como primário.
- **Não bloquear o boot:** um provider opcional inválido não pode derrubar o serviço. A cadeia de
  fallback já resolve o atendimento.
- **`/health` no matcher `@api` e não em rota própria no Caddy:** reutiliza o mesmo `reverse_proxy`,
  com `Cache-Control: no-store` já aplicado (health não pode ser cacheado).

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `/health` público expõe arquitetura interna | só nomes de provider e `configured`/`absent` |
| Health diz "configured" mas a chave está expirada | é limitação conhecida: presença ≠ validade. A verificação real é o comando documentado no `requisito.md` CA-5 |
| Chamar Gemini no health e pagar token | não chamamos — decisão explícita acima |
| Caddy reload derrubar o Affiliate | `caddy validate` antes + `reload` (não `restart`) + Affiliate verificado depois |

## Dívida conhecida

1. **`configured` ≠ `working`.** O health não detecta chave expirada — só ausência. Detectar exigiria
   cachear o último resultado de chamada real (ex.: marcar `groq: "unauthorized"` quando o adapter
   receber 401 e expor isso no health). Boa evolução, não feita aqui.
2. **A chave do Groq continua inválida.** A correção é de **operação** (`console.groq.com/keys`), não
   de código. Sem ela, o log segue com `401` a cada chamada — mas agora o operador sabe onde olhar.
