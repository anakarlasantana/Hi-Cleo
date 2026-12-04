# Desenho — FIX-015

## O problema, medido em produção (05/12/2026)

O template pedia literalmente:

```
ATIVAR-XXXX | Seu Nome | Seu Negócio | Serviços que oferece | Horário de atendimento
```

Nada indica o que é substituível. O comprador copiou e enviou como estava. Resultado:

```json
{"nome": "Seu Nome", "servicos": "Serviços que oferece"}
```

E a Cleo respondia: *"Vi que seu nome é Seu Nome — posso te chamar assim?"*

## O que o FIX-003 já cobria — e o que faltava

| Camada | FIX-003 | Faltava |
| :--- | :--- | :--- |
| Parser | `nomeUtilizavel` rejeita o rótulo | — |
| Texto | — | **o template continua convidando ao erro** |

A guarda protege o banco; ela nao ensina o comprador.

## Decisão

Template com **colchetes**, que é a convenção universal de "substitua isto":

```
ATIVAR-XXXX | [seu nome] | [seu negócio] | [serviços que oferece] | [horário de atendimento]
```

Mais instrução explícita: *"apague os colchetes também"* — senão o valor vira `[Ana]`.

## Defesa em profundidade

`PLACEHOLDER_RE` passou a tolerar delimitadores:

```ts
/^[\[(<]?\s*(seu|sua)?\s*(nome|neg[oó]cio|servi[cç]os?...)\s*[\])>]?\s*$/i
```

Aceita `[seu nome]`, `(seu nome)`, `<seu nome>` e continua rejeitando `Seu Nome`.

## Prevenção do loop (CA-4)

A tela de ativação ganhou um aviso âmbar:

> **Antes de conectar:** desative a *mensagem de saudação* e a *mensagem de ausência* do seu WhatsApp
> Business. Se ficarem ativas, elas respondem à Cleo automaticamente e a conversa entra em loop.

Os FIX-014/017 **contêm** o loop; este aviso **evita** que ele comece.

## Alternativas descartadas

- **Formulário no site em vez de mensagem.** Melhor UX, mas muda o fluxo de ativação inteiro —
  incompatível com o objetivo de colocar em produção agora.
- **Remover o template e pedir campo por campo.** Seriam 5 mensagens a mais no onboarding.
- **Só confiar no parser.** O cadastro sai certo, mas o comprador não entende por quê.
