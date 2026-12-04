# Desenho — FIX-003

## O bug, medido no banco (04/12/2026)

A Cleo respondeu, no onboarding real:

> "Vi que seu nome é **Seu Nome** — posso te chamar assim, ou prefere outro jeito?"

E o `onboarding_states.data` ficou assim:

```json
{
  "nome": "Seu Nome",                    ← rótulo do template salvo como dado
  "servicos": "Serviços que oferece",    ← idem
  "negocio": "Engenheira de software",   ✅ real
  "nome_confirmado": "Ana Karla"         ✅ corrigido depois, na mão
}
```

## Duas causas independentes

### 1. O rótulo do template virava resposta

O onboarding pede o código no formato:

```
ATIVAR-XXXX | Seu Nome | Seu Negócio | Serviços que oferece | Horário de atendimento
```

Quando a pessoa **manda o texto como está**, o parser aceita os rótulos. E o código confirmava sem
questionar:

```ts
// onboarding.service.ts:155 (antes)
if (suggestedName) {
  return `Vi que seu nome é ${suggestedName} — posso te chamar assim...`;
}
```

`"Seu Nome"` é uma string não-vazia — passava direto.

### 2. O `pushName` nunca chegava ao onboarding

O nome do perfil do WhatsApp **já vinha no webhook** e era usado em **todos** os fluxos de cliente:

```ts
leadService.findOrCreate(user.id, phone, pushName);
buildGreetingReply(business, user.name, pushName);
buildNewLeadNotice({ clientName: pushName, ... });
```

Mas no caminho do dono ele era descartado no primeiro salto:

```ts
// message.processor.ts:72 (antes)
await handleSecretaryMessage(container, phone, text, media, messageKey, webhookKey);
//                                                    ↑ pushName não passava

// message.processor.ts:182 (antes)
async function handleSecretaryMessage(container, phone, text, media?, ...)

// message.processor.ts:284 (antes)
const response = await onboardingService.processMessage(user.id, messageText);
```

**O onboarding do dono era o único lugar do sistema onde o `pushName` não existia.**

## A solução

### Guarda ancorada, exportada e testável

```ts
// onboarding.service.ts
const PLACEHOLDER_RE = /^(seu|sua)?\s*(nome|neg[oó]cio|servi[cç]os?(\s+que\s+oferece)?|hor[aá]rio(\s+de\s+atendimento)?|hor[aá]rio)\s*$/i;

export function nomeUtilizavel(valor?: string | null): string | undefined {
  const v = (valor ?? "").trim();
  if (!v) return undefined;
  if (PLACEHOLDER_RE.test(v)) return undefined;
  if (/^\+?\(?\d[\d\s()-]*$/.test(v)) return undefined;   // telefone
  return v;
}
```

**Âncora `^...$` importa:** `"Nome de Jesus"` é nome real e passa; `"nome"` (só o rótulo) é rejeitado.

### Prioridade explícita

```ts
const suggestedName =
  nomeUtilizavel(pushName) ??                 // 1. perfil do WhatsApp
  nomeUtilizavel(state.data.nome_confirmado) ?? // 2. já confirmado
  nomeUtilizavel(state.data.nome) ??            // 3. da ativação
  "";
```

### Plumbing

```
webhook (pushName)
  └─ handleSecretaryMessage(..., pushName, ...)          ← novo parâmetro
       └─ onboardingService.processMessage(userId, text, pushName)   ← novo parâmetro
            └─ handleIntroConfirmation(userId, state, pushName)      ← novo parâmetro
                 └─ nomeUtilizavel(pushName) ?? ...
```

## Decisões e por quês

- **Função exportada, não método privado:** permite testar a regra isolada (25 testes) sem montar o
  service inteiro. A regra é o ponto frágil, não o fluxo.
- **`undefined` em vez de `""`:** o `??` em cadeia só avança em `null`/`undefined`. Devolver `""`
  quebraria a prioridade — o primeiro candidato vazio venceria.
- **Regex ancorada:** rejeitar `"nome"` sem rejeitar `"Nome de Jesus"` exige `^...$`.
- **Rejeitar telefone:** `+5511999999999` no campo de nome não serve para tratar ninguém, e o
  `getUserDisplayName` já fazia essa checagem — a guarda agora vale para todos os candidatos.
- **Não mexer no parser de IA:** a correção é na **leitura** do nome. Mexer no parse arriscaria
  quebrar a extração de `negocio`/`servicos`, que funcionou.
- **`pushName` como primeira opção, não a única:** o dono pode querer ser chamado por outro nome; a
  confirmação continua existindo ("posso te chamar assim, ou prefere outro jeito?").

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| `pushName` ser apelido estranho (`"Zé ⚡"`) | a pergunta de confirmação continua; o dono pode trocar |
| Nome real parecido com rótulo (`"Rita Nome"`) | âncora exata: só rejeita quando a string **inteira** é o rótulo |
| Fluxo de cliente quebrar | `handleUserWhatsAppMessage` não foi tocado; 3 suítes existentes cobrem |
| Registros já gravados com placeholder | **descartado** — a compra de teste será apagada |
| Guarda bloquear nome legítimo em outro idioma | regex é pt-BR; nome estrangeiro passa (não casa com os rótulos) |

## Dívida conhecida

`sanitizeMessageText` e o parser da ativação continuam aceitando os rótulos na **entrada**. A guarda
atual protege a saída (o que é sugerido/confirmado). Uma correção definitiva rejeitaria o rótulo já na
extração, poupando uma rodada de perguntas.
