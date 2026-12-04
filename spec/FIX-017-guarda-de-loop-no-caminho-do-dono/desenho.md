# Desenho — FIX-017

## O que aconteceu

O FIX-014 entrou em produção e funcionou **para o cliente**:

```
14:16:02  { motivo: "auto-resposta" }   lead RoBo silenciado   ✅
14:17:30  { motivo: "repeticao" }       silenciado             ✅
```

E mesmo assim, minutos depois:

```
02:12  Seu Nome (dona)  inbound   "Olá! 😊 Sou a assistente de Seu Nome..."
02:12  Seu Nome         outbound  "Não entendi bem. Pode reformular?"
02:12  Cleo             inbound   "Não entendi bem..."
02:12  Cleo             outbound  "Olá! 😊 Sou a assistente de Seu Nome..."
02:17  Seu Nome         inbound   (mesma saudação)          ← ainda em loop
```

## A causa: dois caminhos, uma guarda

```
message.processor.ts
├── handleSecretaryMessage     linha 183   ← conversa DONO ↔ Cleo   (sem guarda)
├── handleOwnerMessage         linha 488
├── handleUserWhatsAppMessage  linha 538   ← conversa CLIENTE ↔ Cleo (guarda na 621)
```

O FIX-014 colocou a guarda **dentro** de uma função. A outra função responde pelo mesmo motivo e não
tinha proteção. Corrigir um caminho não corrigiu o outro.

## Por que a auto-resposta é o caso dominante aqui

Quando a Cleo avisa a dona, o WhatsApp dela (Business, com saudação ativa) responde automaticamente.
Essa resposta chega na instância `secretary` — **é** a conversa do dono. O texto é sempre o mesmo, o
que faz `pareceAutoResposta` resolver sem histórico.

## Decisão: extrair, não copiar

```ts
async function avaliarGuardaDeLoop(container, { text, origem, leadId?, userId?, phone? })
```

| Parâmetro | Caminho do cliente | Caminho do dono |
| :--- | :--- | :--- |
| `leadId` | já resolvido (`lead.id`) | — |
| `userId` + `phone` | — | resolve o lead do dono |
| `origem` | `'cliente'` | `'secretary'` (vai no log) |

Duas consultas só quando necessário:

1. `pareceAutoResposta` → sem query. Se bater, retorna.
2. `leadService.findByPhone` + `messageRepo.getByLead` → só para repetição.

O bloco inline de 27 linhas do caminho do cliente foi **removido** e substituído por uma chamada —
CA-2 do FIX-014 (fonte única) agora é verdade.

## Bônus: uma query a menos

A resolução do dono (`userRepo.findByPhone`) que a guarda já fazia passou a ser reaproveitada pelo
fluxo abaixo (`donoPorTelefone`), em vez de repetir a query.

## Alternativas descartadas

- **Copiar a guarda para `handleSecretaryMessage`.** Duas cópias divergem na primeira manutenção.
- **Mover a guarda para o dispatcher (antes de escolher o handler).** Seria mais limpo, mas o
dispatcher não tem `leadId` nem o dono resolvido — exigiria resolver antes de saber se a mensagem
vai ser processada, pagando a query em todo job.
- **Silenciar por número fixo.** O loop não vem de um número específico; vem do padrão textual.

## Resultado

`+3 testes` cobrindo o caminho do dono, incluindo "continua respondendo mensagem legítima" para
garantir que o fail-open não virou bloqueio.
