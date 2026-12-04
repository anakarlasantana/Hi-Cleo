---
id: TEST-002
titulo: Guardas de propriedade no harness para nao testar a entidade errada
persona: operadora
prioridade: ALTA
entidade_principal: conta
fonte_de_verdade: "users.owner_user_id ?? users.id"
prova_negativa: "criar o colaborador com business proprio via createTestUser faz o teste passar mesmo com o FIX-019 ausente -- o teste precisa falhar nesse setup"
estado: corrigido
origem: "05/12/2026. Ao modelar o cenario de Equipe, a leitura errada da doc ('business profile independente') levaria a criar o colaborador com createTestUser(..., servicesInfo) -- e esse helper SEMPRE cria business proprio. Resultado: o colaborador teria o negocio certo e o teste passaria verde com o FIX-019 nao corrigido. O harness tambem nao permite criar colaborador real (createTestUser nao aceita owner_user_id), entao o cenario criaria um dono orfao e mediria a entidade errada. Faltava no harness: vocabulario de conta x sessao, gate na spec, e teste que proibe resolver ativo do negocio por sessao."
---

## Historia

Como operadora, quero que **o harness me impeca de testar a entidade errada**, para que um teste verde signifique alguma coisa -- hoje ele passaria com o bug presente se o setup criasse o colaborador com negocio proprio.

## Regras de negocio

- **O teste tem que falhar quando a premissa esta errada.** Um verde que nao prova nada e pior que um vermelho.
- **Antes de implementar, declarar a entidade.** Toda spec diz se o dado e da conta ou da sessao, qual a fonte de verdade e como o teste falha se errar.
- **A regra vira check, nao recomendacao.** Vocabulario, gate e teste automatico -- o que depende de alguem lembrar, volta a acontecer.
- **Toda persona declara seu papel** (`dono` ou `atendente`) e o harness valida contra o usuario criado.

## Criterios de aceite

- **CA-1** -- `.harness/context/modelo-de-conta.md` shall documentar conta, sessao, ativo do negocio, ativo da sessao e a pergunta de ouro. Prova: arquivo existe e o teste le as 4 definicoes.
- **CA-2** -- `context.json -> architectureRules` shall incluir a regra conta x sessao. Prova: string presente no array.
- **CA-3** -- Spec nova sem `entidade_principal`/`fonte_de_verdade`/`prova_negativa` shall reprovar. Prova: `spec-estrutura.test.ts` varre `spec/*/requisito.md`; as 30 anteriores tem `legacy: true` e sao isentas.
- **CA-4** -- `propriedade.test.ts` shall proibir `getBusiness(user.id)`, `findOrCreate(user.id, 'materials')` e `countActiveUsers(user.id)`, exigindo `contaDe`. Prova: varredura do source; falha ao encontrar o padrao.
- **CA-5** -- `createTestUser({ ownerUserId })` shall criar colaborador real e **nao** criar business. Prova: `businesses` sem linha para o id do colaborador.
- **CA-6** -- `validarPapelDaPersona()` shall reprovar papel incoerente com o usuario criado. Prova: atendente sem `owner_user_id` e dono com `owner_user_id` falham.
- **CA-7** -- Toda persona shall declarar `papel` e `validarPersona` shall exigir. Prova: teste de schema das 22 personas.
- **CA-8** -- Cenario `equipe-atendente` shall reprovar quando o FIX-019 nao esta aplicado. Prova: rodada local vermelha antes do fix, verde depois.
- **CA-9** -- Cenario `solo-negocio-do-dono` shall passar, provando que Solo nao regrediu. Prova: rodada local verde.
- **CA-10** -- O cenario de equipe shall verificar que o business do colaborador esta vazio (autodefesa da premissa). Prova: mensagem "setup invalido" quando estiver preenchido.

## Nao-objetivo

- **Preencher o frontmatter nas 30 specs antigas agora.** Elas ficam com `legacy: true`; preenche conforme cada uma for tocada. Sem isso o gate nasce vermelho e vira ruido.
- **Corrigir o bug.** E o `FIX-019`; esta spec entrega as guardas e os cenarios que provam a correcao.
- **Cobrir Empresa/Empresa (8 slots) em cenario.** O limite e provado por teste unitario no FIX-019; no harness basta o caso de 3.

## Validacao (05/12/2026)

| Camada | Estado |
| :-- | :--- |
| L1 vocabulario | `.harness/context/modelo-de-conta.md` criado |
| L2 regra injetada | entrada em `architectureRules` |
| L3 gate da spec | `quality/spec-estrutura.test.ts` — 7 testes; 28 specs antigas com `legacy: true` |
| L4 teste de propriedade | `shared/propriedade.test.ts` — 10 testes |

Harness: 22 personas (todas com `papel`), `createTestUser({ ownerUserId })` sem
business, `validarPapelDaPersona`, `getBusiness()`, `seedClienteDoDono()`.

### Provado no banco (setup do cenario `equipe-atendente`)

```
Carla Mendes (conta)   | plan equipe | colaborador: f | business: 1
Jessica Alves (sessao)| plan solo   | colaborador: t | business: 0
```

E a notificacao ao dono saiu com o nome do cliente correto ("Rafael"), provando
que a persona e' quem manda a mensagem — nao o dono.

### Pendente

- **CA-8 / CA-9 (rodada verde dos cenarios)** — bloqueado por cota de IA: a Cleo
  respondeu pelo fallback (`Gemini 429`) e o gerador de persona local
  (`qwen3:1.7b`) entrou em repeticao. Rodar quando houver provider com cota.

## Fechamento (05/12/2026)

Os dois cenarios rodaram **verdes (1.00)** com DeepSeek como provider:
`equipe-atendente` e `solo-negocio-do-dono`.

### Bug de harness que so apareceu ao rodar

Colisao de telefone nos fixtures. O padrao `55489990/55489991 + persona.phone.slice(-5)`
produziu o **mesmo numero** do cliente no cenario de equipe:

```
persona #21 (Mariana) = 5548999 + 120 + 020 = 5548999120020
fixture do atendente  = 55489991 + 20020      = 5548999120020   <- IGUAL
```

Com telefones iguais, `isOwnerMessage()` acha que quem escreveu e o dono e a
mensagem cai no caminho do DONO — no relatorio isso apareceu como
"Clientes novos de hoje: nenhum" no meio de um atendimento ao cliente.

Corrigido com prefixo `55859x`, que nao colide com a faixa `5548999<idx>`
usada pelas personas.

**Licao registrada:** o guard de papel (CA-6) valida a entidade do USUARIO, mas
nao a unicidade do telefone. Uma colisao de telefone faz o sistema escolher o
caminho errado antes de qualquer assercao rodar.
