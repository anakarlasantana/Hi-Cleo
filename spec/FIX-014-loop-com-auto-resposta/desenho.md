# Desenho — FIX-014

## O loop, medido em produção (05/12/2026)

```
14:07:39  inbound   "Olá! 😊 Sou a assistente de Seu Nome. Já anotei seu contato..."
14:07:40  outbound  "Não entendi bem. Pode reformular?"
14:07:43  inbound   (mesma saudação)
14:07:44  outbound  "Não entendi bem..."
14:07:47  inbound   (mesma saudação)
```

**3 voltas em 8 segundos.** Cada volta: uma chamada de IA (~8.734 ms de processamento), uma mensagem
no número, mais risco de ban.

## O ciclo

```
Cleo responde  →  saudação automática do WhatsApp responde
               →  Cleo interpreta como comando novo
               →  "Não entendi bem"  →  dispara a saudação de novo  →  ∞
```

Dois robôs conversando entre si. **Qualquer dono com mensagem de saudação ou ausência ativa** entra
nisso — é o comportamento padrão do WhatsApp Business.

## Decisão: função pura + fail-open

`loop-guard.ts` recebe texto e histórico, devolve decisão. Sem rede, sem IA, testável em milissegundos.

| Sinal | Função | Precisa de histórico? |
| :--- | :--- | :--- |
| Frase de robô | `pareceAutoResposta()` | não — 9 padrões |
| Repetição mecânica | `repeticaoSuspeita()` | sim — 3+ iguais em 10 min |
| Decisão | `deveSilenciarContato()` | — |

Ordem: auto-resposta primeiro (economiza a query). Repetição depois.

```ts
try {
  if (await avaliarGuardaDeLoop(...)) return;   // antes de gerar QUALQUER resposta
} catch { /* fail-open */ }
```

## Por que fail-open

A guarda é antifraude, não política de segurança. Se ela quebrar, o custo de errar é **deixar um
cliente real sem resposta** — pior que o loop. Falha → segue respondendo.

## Alternativas descartadas

- **Detectar por metadado** (`fromMe`, `isBaileys`). Não distingue saudação automática de pessoa, e
  não é testável sem rede.
- **Limitar mensagens por contato/hora.** Trata o sintoma; a primeira resposta já teria ido e o loop
  continuaria a cada hora.
- **Só bloquear após N voltas.** As N voltas já custaram N chamadas de IA.

## Resultado em produção

```
14:16:02  mensagem recebida   textLength=86
14:16:02  { motivo: "auto-resposta" }
14:16:02  processada em 48ms          ← antes: 8.734 ms
```

**48 ms** = nenhuma chamada de IA.

## Limitação conhecida

O FIX-014 cobriu apenas o caminho do cliente. A conversa dono ↔ Cleo continuou em loop até o
**FIX-017** — ver essa spec.
