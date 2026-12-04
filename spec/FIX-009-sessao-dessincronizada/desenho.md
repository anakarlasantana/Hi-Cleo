# Desenho — FIX-009

## O problema, medido em produção (05/12/2026)

```
Evolution:  user-6c882991... | open              ← conectado
Banco:      status = disconnected                ← dessincronizado

connected_at    13:09:24
disconnected_at 13:10:00     ← 36 segundos depois
last_check      13:09:24     ← nunca mais verificado
```

A cadeia que silencia o atendimento:

```
whatsapp_sessions.findByInstance()   → filtra status='active' → null
message.processor: if (!session)     → return (sem log antes do FIX-010)
```

## Por que o sistema não se recuperou

| Peça | O que existia | O que faltava |
| :--- | :--- | :--- |
| `connection-monitor.cron` | `markDisconnected()` | **reativação** |
| Iteração | `listActiveSessions()` | a órfã `disconnected` é **invisível** para a própria reconciliação |

O monitor era uma via de mão única: sabia marcar queda, nunca reverter. Um `open` perdido (restart no
meio do evento) deixava a sessão órfã **para sempre**.

## Decisão

`decidirReconciliacao(estadoEvolution, estadoBanco)` — função pura, dois sentidos:

| Evolution | Banco | Ação |
| :--- | :--- | :--- |
| `open` | `disconnected` | `activateSession()` |
| `close` | `active` | `markDisconnected()` |
| `open` | `active` | nada |
| `close` | `disconnected` | nada |

Mais `listAllSessions()` no port: a reconciliação precisa **ver** a sessão que está errada.

## Alternativas descartadas

- **Só reagir ao webhook `connection.update:open`.** Foi exatamente o que falhou: o evento se perde no
  restart. Reconciliação por polling é a rede de segurança.
- **Reconectar automaticamente (gerar QR).** Exige o dono escaneando; não é automatizável com segurança.
- **Confiar no banco como verdade.** O banco é derivado; a Evolution é a fonte.

## Riscos

`activateSession` roda a cada 5 min para sessões já ativas? Não: `decidirReconciliacao` retorna
`nada` para `open + active`. Idempotência garantida pelo predicado, não pelo índice.
