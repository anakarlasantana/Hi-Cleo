# Desenho — TEST-001

## O problema: quatro bugs passaram pelos 17 testes E2E

| Bug | Passou porque |
| :--- | :--- |
| BUG-011 `"Vi que seu nome é Seu Nome"` | nenhum cenário verifica **placeholder na resposta** |
| BUG-012 `follow_ups = 0` | nenhum cenário faz o **tempo passar** |
| BUG-013 dono virou lead | nenhum cenário exercita o **caminho do dono** |
| BUG-015 negócio trocado | o judge avalia texto, não o **estado gravado** |

Causa estrutural, não pontual:

```
1. os cenários só exercitam conversa de CLIENTE
2. o judge avalia UMA dimensão (a resposta soa bem?)
3. nenhum cenário testa o DONO
4. nenhum cenário testa a passagem do tempo
```

## Decisão 1: regras determinísticas antes do judge

Um judge de IA é não-determinístico, custa token e **pode passar por cima do óbvio**. Quatro dos
cinco bugs acima não exigiam IA para ser detectados:

```ts
encontrarPlaceholders(resposta)   // "Seu Nome" na resposta → REPROVA
avaliarResposta(pergunta, resp)   // veredito combinado
validarPersona(persona)            // toda persona declara expectativaProximoPasso?
```

**18 testes** em `quality-rules.test.ts`, incluindo a leitura real de `personas.json`: as **19
personas** passam no schema e existem **2 do caminho do dono**.

## Decisão 2: `expectativaProximoPasso` por persona

Antes cada persona descrevia só o tom. Agora declara o que o **cliente** deve entender como próximo
passo. Isso transforma "a resposta é boa?" em "a resposta move a conversa?".

## Decisão 3: cenários que faltavam

| Cenário | Cobre |
| :--- | :--- |
| `dono-onboarding` | CA-4 — dono com `pushName` real |
| `follow-up-estagnado` | CA-5 — lead NULL + tempo passando |
| `dono-consulta-clientes` | CA-6 — listagem sem o dono nem a Cleo |

## Estado: parcial (assumido)

✅ Regras determinísticas + 19 personas validadas
⏳ **`judge.ts` não reescrito.** Tem 451 linhas de prompt; as 4 dimensões exigem validar o prompt
numa rodada real do harness. Declarar pronto sem rodar seria mentira.

## Por que não rodar agora

O harness consome tokens de IA reais e precisa de ambiente estável. A camada determinística cobre o
que dava para **garantir por código**; o resto é validação empírica, não implementação.
