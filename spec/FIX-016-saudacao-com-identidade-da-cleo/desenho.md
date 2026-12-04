# Desenho — FIX-016

## O problema, medido em produção (05/12/2026)

```ts
// generate-client-reply.ts — antes
return `Olá! 😊 Sou a assistente de ${ownerName}. Já anotei seu contato e vamos te retornar em breve!`;
```

Com `ownerName = "Seu Nome"` (FIX-008 ainda não tinha corrigido a gravação):

> "Olá! 😊 Sou a assistente de **Seu Nome**. Já anotei seu contato..."

Dois problemas numa frase: a marca do produto desaparece e o texto sai quebrado.

## Decisão

| Elemento | Origem |
| :--- | :--- |
| **"Cleo"** | constante do produto — não é configurável |
| **nome do negócio** | dinâmico, opcional |

```ts
nomeDoNegocio(ownerName)  // recusa placeholder E telefone
→ "Sou a Cleo, a assistente de Salão da Ana."
→ "Sou a Cleo, a assistente."        // nome inválido: omite
```

Três tons, mesma identidade:

| Tom | Antes | Depois |
| :--- | :--- | :--- |
| Padrão | "Sou a assistente de X." | "Sou a Cleo, a assistente de X." |
| Formal | "Sou a assistente de X." | "Sou a Cleo, assistente de X." |
| Casual | "Sou a assistente de X." | "Sou a Cleo, assistente de X." |

## Por que omitir em vez de mostrar o placeholder

"Sou a Cleo, a assistente." é uma frase completa e verdadeira. "Sou a Cleo, a assistente de Seu
Nome." parece bug — e é. Entre degradar o texto e exibir lixo, degradar.

## Alternativas descartadas

- **Usar sempre o nome do WhatsApp (`pushName`) do dono.** Ele pode ser apelido ("Ana ❤️") ou emoji.
  Serve para perguntar "posso te chamar de X?", não para assinar a apresentação do negócio.
- **Nome da persona configurável (white-label).** Cleo é a marca; abrir isso é decisão de produto,
  não de bug.
- **Manter "assistente" sem nome.** Foi o que causou a quebra; e o cliente final não sabe com quem fala.

## Prova em produção

```
05/12/2026 14:17  lead: Jéssica Albuquerque (558588241562)
  outbound  "Olá! 😊 Sou a Cleo, a assistente. Já anotei seu contato e vamos te retornar em breve!"
```

Nome do negócio omitido porque `users.name` ainda era "Seu Nome" — comportamento correto do CA-3.
