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

## Estado (05/12/2026) — correção de um diagnóstico errado meu

A spec nasceu dizendo que "o judge avalia apenas a resposta, uma dimensão". Ao abrir
o código isso **não era verdade**: `judge.ts` já tem 5 dimensões
(`relevancia`, `tom_de_voz`, `factualidade`, `completude`, `naturalidade`) mais
`corretude_funcional` em cenários técnicos, e `evaluateDeterministic` já existia.

O que estava realmente quebrado era mais específico:

| Achado | Consequência |
| :--- | :--- |
| `expectativaProximoPasso` existia no `personas.json` e era **descartado** no `loadPregeneratedPersonas` | o judge não tinha contra o que comparar "próximo passo" — dado morto |
| `Persona` não declarava o campo | nem o TypeScript cobrava o repasse |
| O judge não usava `quality-rules` | placeholder reprovava só se a IA percebesse |

### Feito

| # | Entrega |
| :-- | :--- |
| T-1 | 19 personas com `expectativaProximoPasso` (2 do caminho do dono) |
| T-2 | `quality-rules.ts` (puro): `encontrarPlaceholders`, `temProximoPasso`, `avaliarResposta`, `validarPersona` |
| T-3 | 18 testes em `quality-rules.test.ts`, incluindo leitura real do `personas.json` |
| T-4 | `Persona.expectativaProximoPasso` + repasse no loader + injeção no prompt (ambos os prompts) |
| T-4b | **Pré-filtro determinístico** em `evaluateConversation`: placeholder reprova **antes** de gastar token |

### Decisão de desenho no pré-filtro

Só **placeholder** reprova automaticamente. "Sem próximo passo" vai como
**observação** para o judge, não como falha:

> "acolho e o responsável te retorna" não tem marcador de próximo passo e é o
> comportamento **correto** em `client_unknown_question`.

Reprovar isso por regra criaria falso negativo em massa — o mesmo tipo de erro
que `avaliarResposta` cometeria se fosse aplicado sem contexto.

### Pendente (honesto)

| # | Item | Por que não agora |
| :-- | :--- | :--- |
| T-5 | 3 cenários novos (`dono-onboarding`, `follow-up-estagnado`, `dono-consulta-clientes`) | exigem implementação em **4 arquivos** (`config.ts`, `autonomous-user.ts` em 3 switches, `conversational.ts`, `judge.ts`) **e setup de runtime** (semear leads, simular passagem de tempo). Escrever às cegas, sem rodar, produziria cenário que quebra na primeira execução — pior que não ter |
| T-6 | Rodar o harness e registrar as 4 notas por persona | precisa Docker + provider de IA + backend; consome tokens reais |

### Como validar o que foi feito

```bash
cd tests/e2e-quality && ../../backend/node_modules/.bin/tsc -p tsconfig.json --noEmit   # 0 erros
cd backend && npx vitest run src/modules/quality                                            # 18 testes
```

### Segunda rodada (05/12/2026) — cenário novo e dois bugs do harness

`follow-up-estagnado` implementado e **provado em execução real** (docker +
backend local, persona Marina Costa):

```
inbound   tenho cliente sem resposta? quem tá me esperando?
outbound  Clientes esperando retorno:
          1. Carla Nogueira (5548988880011)   <- last_interaction NULL
          2. Diego Prado (5548988880012)      <- 3 dias
```

Era o BUG-012/FIX-005: antes a resposta era "está tudo em dia" com conversa
pendente. O seed `seedLeadsParaFollowUp` cria exatamente essa forma de dado —
`seedClientLeads` não serve porque cria lead com interação **recente**.

**Bug 1 — personas com cenário inexistente.** Duas das 19 personas usavam
`dono_onboarding` e `dono_consulta_clientes`, que **não existem** no union
`Scenario`. O harness caía no `default` do switch, rodava sem setup e produzia
conversa sem sentido — contada como reprovação da Cleo. Minha afirmação anterior
de que "as 19 personas passam no schema" valia só para `validarPersona`, que
checa string não vazia e nunca se o cenário existe.

| Antes | Depois |
| :--- | :--- |
| `dono_onboarding` | `onboarding` |
| `dono_consulta_clientes` | `owner_command` |

`loadPregeneratedPersonas` agora valida contra `scenarios` do `config.ts` e
**falha com o nome e a lista**.

**Bug 2 — harness quebrado no Linux.** O compose fixava
`E2E_OLLAMA_BASE_URL=http://host.docker.internal:11434`; em Linux com
`network_mode: host` esse nome não resolve e o run aborta com "Ollama
indisponível — fetch failed". Agora respeita o `.env`, com padrão no loopback.

**Armadilhas da plataforma.** `seedClientLeads` passou a plantar,
opcionalmente, o dono e o número da Cleo como leads — assim qualquer cenário de
dono prova o filtro do FIX-006/FIX-012, que antes só o teste unitário cobria.

### Ainda pendente

| # | Item | Motivo |
| :-- | :--- | :--- |
| CA-4 | `dono-onboarding` como cenário próprio | coberto por `onboarding` + pré-filtro de placeholder (que reprova "Seu Nome" antes da IA). Cenário dedicado duplicaria |
| CA-6 | `dono-consulta-clientes` como cenário próprio | coberto por `owner_command` com as armadilhas plantadas |
| CA-7/8 | Rodar a suíte completa e registrar as notas | o veredito do judge não fechou: `qwen3:1.7b` em CPU leva minutos por turno; Gemini deu HTTP 429 e a chave Groq está inválida (BUG-004) |
