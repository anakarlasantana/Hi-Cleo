# Desenho -- TEST-002

## O erro que originou esta spec

O modelo mental estava errado **antes do codigo**. Este texto -- de uma spec minha,
rasunhada antes de ler o codigo -- descreve o erro inteiro:

```
// DONO A -- a persona (grafica)
createTestUser(persona.phone, pessoa.name, { onboardingComplete: true, servicesInfo: 'Grafica: ...' })

// DONO B -- OUTRO telefone, mesmo numero da Cleo, negocio diferente
const donoB = createTestUser(telefoneB, 'Rita Oficina', { onboardingComplete: true, servicesInfo: 'Oficina: ...' })
```

Duas falhas silenciosas:

| # | Falha | Efeito |
| :-- | :--- | :--- |
| 1 | `createTestUser` nao aceita `owner_user_id` | os dois viram **donos orfaos**; o cenario mede a entidade errada e passa |
| 2 | `createTestUser` **sempre** cria business proprio | o colaborador ganharia o negocio certo, e o teste ficaria **verde com o bug presente** |

A falha 2 e a mais perigosa: um verde que nao prova nada. Foi a mesma classe do
incidente das personas com cenario inexistente (`dono_onboarding`, `dono_consulta_clientes`)
-- validacao que passava por checar a coisa errada.

## As 4 camadas

```
L1 vocabulario   .harness/context/modelo-de-conta.md
                 o modelo mental correto, com a pergunta de ouro

L2 regra         context.json -> architectureRules
                 injetada no prompt de plan/spec/code

L3 gate          frontmatter da spec + spec-estrutura.test.ts
                 nao da para iniciar a esteira sem declarar a entidade

L4 teste         propriedade.test.ts + validarPapelDaPersona + createTestUser
                 o codigo e o setup nao podem repetir o erro
```

Cada camada pega um momento diferente: L1 falha antes de pensar, L2 antes de planejar,
L3 antes de escrever codigo, L4 depois.

## L1 -- vocabulario (o que faltava)

`.harness/context/modelo-de-conta.md`:

| Termo | Definicao | Campo canonico |
| :--- | :--- | :--- |
| Conta | o negocio; a entidade que paga | `users.owner_user_id ?? users.id` |
| Sessao | um numero conectado que atende | `users.id` |
| Ativo do negocio | existe **uma vez** por conta | `businesses`, catalogo, `rules`, slots |
| Ativo da sessao | existe **por numero** | `leads`, `messages`, `follow_ups` |

E a pergunta que resolve qualquer duvida nova:

> *Se o dono contratar mais um atendente, este dado deve ser o mesmo nos dois numeros?*
> Sim -> conta. Nao -> sessao.

A frase que faltava: "business profile independente" descrevia **numeros**; eu apliquei a
**negocios**.

## L2 -- regra injetada

`context.json -> architectureRules` recebe:

```
"Todo ativo do NEGOCIO (business, catalogo de materiais, regras, slots) resolve pela CONTA:
users.owner_user_id ?? users.id. Conversas (leads, mensagens, follow_ups) resolvem pela SESSAO:
users.id. Antes de implementar, DECLARE qual das duas e a entidade do dado e cite a coluna que prova."
```

## L3 -- gate na spec

Frontmatter obrigatorio (o mesmo que FIX-019 e esta spec ja usam):

```yaml
entidade_principal: conta | sessao
fonte_de_verdade: users.owner_user_id ?? users.id
prova_negativa: "como o teste falha se usar a entidade errada"
```

`prova_negativa` e o campo que teria me pegado: obriga a escrever **como o teste falha**,
nao so o que ele verifica.

`spec-estrutura.test.ts` varre `spec/*/requisito.md` e falha se faltar. As 30 specs
anteriores recebem `legacy: true` no frontmatter e ficam isentas ate serem tocadas.

## L4 -- teste de propriedade

`backend/src/shared/propriedade.test.ts` proibe os padroes que causaram o bug:

```ts
// ativo do NEGOCIO resolvido por sessao = bug (FIX-019)
proibido: /getBusiness\((user|session)\.(id|user_id)\)/
proibido: /findOrCreate\((user)\.id,\s*'materials'/
proibido: /countActiveUsers\((user)\.id\)/

// e o resolver precisa existir
 exigido: /contaDe\(/
```

Mais a autodefesa do cenario (CA-10):

```ts
// o business do colaborador PRECISA estar vazio, senao a assercao
// "respondeu com o negocio da conta" nao prova nada
expect(businessDoColaborador?.services).toBeFalsy()
```

## Guarda de papel

```ts
export type PapelDaPersona = 'dono' | 'atendente';

/**
 * O cenario tem que montar a entidade CERTA.
 *
 * 'atendente' com owner_user_id nulo => o harness criou um dono disfarcado.
 * 'dono' com owner_user_id preenchido => criou um colaborador e chamou de dono.
 * Nos dois casos o teste mede a propriedade errada -- falha ANTES da conversa.
 */
export function validarPapelDaPersona(papel, usuarioCriado): string[]
```

## Por que nao so "avisar" no prompt

Recomendacao em prompt e probabilistico. O que mudou nesta sessao foi um **teste
vermelho** que me obrigou a olhar. As camadas L3 e L4 sao mecanicas de proposito: elas
falham sozinhas, mesmo quando quem escreve esta confiante do modelo errado.
