# Desenho — FIX-010

## O problema, medido em produção (05/12/2026)

```ts
// message.processor.ts — antes
const session = await sessionRepo.findByInstance(instance);
if (!session) return;          // ← silêncio absoluto
```

Com a sessão dessincronizada (FIX-009), a Cleo ficou muda por ~2h. O log não tinha **uma linha**
sobre o descarte. O único sinal foi o usuário dizendo "a Cleo não responde".

## Por que o sistema não avisou

| Onde | O que faltava |
| :--- | :--- |
| `handleUserWhatsAppMessage` | nenhum log no early-return |
| `/health` | não conhece sessões por instância |
| Monitor | só reconciliava (e mal — FIX-009) |

## Decisão

Transformar o descarte em **evento explícito**:

```ts
container.logger.warn(
  { module: 'processor', instance },
  'mensagem descartada: instancia sem sessao ATIVA em whatsapp_sessions (ver /health e o monitor de conexao)',
);
```

O texto é **acionável** — diz o que olhar. Sem o conteúdo da mensagem (LGPD).

## Alternativas descartadas

- **Logar o texto da mensagem.** Vaza dado pessoal em log de produção.
- **Lançar exceção.** O job falharia e o BullMQ reprocessaria para sempre uma mensagem que nunca
  vai ter sessão.
- **Retornar `false` e deixar o chamador logar.** O chamador não tem o contexto `instance`.

## O que ficou de fora (backlog)

Alerta ativo por WhatsApp ao admin quando o descarte repetir N vezes. Falta o canal
(`MONITOR_ADMIN_PHONE`) e um limiar para não spammar.
