# Desenho — FIX-018

## O problema, medido no código (05/12/2026)

```
handleSecretaryMessage  (message.processor.ts)

  :291  const onboardingComplete = await onboardingService.isComplete(user.id)
  :292  if (!onboardingComplete) {
  :301      await respond('Não consegui entender o áudio...')  return   ← saída 1
  :308      const response = await onboardingService.processMessage(...)
  :309      await respond(response, ownerLead.id)              return   ← saída 2
         }

  :383  await messageRepo.save(ownerLead.id, text, 'inbound')   ← inalcançável no onboarding
```

Três saídas antecipadas antes da gravação. `respond()` grava **só** o outbound.

## Por que o `respond` não resolve

```ts
const respond = async (replyText, leadId) => {
  if (leadId) await messageRepo.save(leadId, replyText, 'outbound');   // só a resposta
  await safeSend(...);
};
```

Foi desenhado para não perder *a resposta* se o WhatsApp falhar. Não é o lugar do inbound.

## Impacto em cadeia

| Consumidor | Efeito de não ter inbound |
| :--- | :--- |
| `recentOwnerHistory()` | a IA responde sem lembrar do que o dono disse |
| Guarda do FIX-017 | `repeticaoSuspeita` recebe lista vazia → só `pareceAutoResposta` atua |
| Auditoria / tela | o dono não consegue reler a própria fala |

O loop observado **foi** contido porque o texto é sempre a mesma saudação (auto-resposta pega sem
histórico). Mas repetição de texto humano passa.

## Decisão

Mover a gravação do inbound para **antes** do bloco de onboarding:

```ts
const ownerLead = await leadService.findOrCreate(user.id, phone, user.name || 'Dono');
await messageRepo.save(ownerLead.id, text, 'inbound');   // ← sobe para cá

const onboardingComplete = await onboardingService.isComplete(user.id);
...
// :383 → remover (evita duplicar)
```

Simples, um ponto, sem duplicação — e o `respond` continua cuidando só do outbound.

## Alternativas descartadas

- **Gravar dentro de `onboardingService.processMessage`.** O serviço é de domínio do onboarding, não de
  mensageria; e os outros caminhos (termos, comandos) ficariam de fora.
- **Gravar no `respond` também o inbound.** Mistura as responsabilidades e gravaria a cada resposta
  (duplicando).
- **Deixar como está e depender só de `pareceAutoResposta`.** Funciona para saudação automática, falha
  para repetição de texto humano — que é o segundo sinal da guarda.

## Ordem em relação à FEAT-001

A FEAT-001 (pausa do serviço) exige "persistir o inbound **antes** de silenciar". Sem este fix, pausar o
atendimento durante o onboarding **perderia** a mensagem do dono. Por isso FIX-018 vem primeiro.

## Risco

`text` pode chegar vazio quando a mensagem é áudio ainda não transcrito. A gravação passa a usar o
`text` bruto (ex.: `[áudio]`) — o que é melhor que não gravar nada. A transcrição continua substituindo
`messageText` só para a IA.
