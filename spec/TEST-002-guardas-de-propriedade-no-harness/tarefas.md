# Tarefas -- TEST-002

> Depende do `FIX-019` estar implementado (o cenario CA-8 precisa de um comportamento
> que hoje esta errado para poder reprovar e depois passar).

## Camada L1 -- vocabulario

- **T-1** -- escopo: `.harness/context/modelo-de-conta.md` (novo) -- fronteira: doc -- cobre: CA-1 -- wave: 1
  (4 termos + pergunta de ouro + tabela de qual tabela pertence a quem)

## Camada L2 -- regra injetada

- **T-2** -- escopo: `.harness/context.json` -- fronteira: doc -- cobre: CA-2 -- wave: 1
  (entrada em `architectureRules` com a regra conta x sessao)

## Camada L3 -- gate na spec

- **T-3** -- escopo: `backend/src/modules/quality/spec-estrutura.test.ts` (novo) -- fronteira: teste -- cobre: CA-3 -- wave: 2 (depende T-1)
  (varre `spec/*/requisito.md`; exige os 3 campos; isenta `legacy: true`)
- **T-4** -- escopo: `spec/*/requisito.md` (30 antigas) -- fronteira: doc -- cobre: CA-3 -- wave: 2
  (adicionar `legacy: true` no frontmatter de cada uma, em lote)

## Camada L4 -- teste de propriedade

- **T-5** -- escopo: `backend/src/shared/propriedade.test.ts` (novo) -- fronteira: teste -- cobre: CA-4 -- wave: 2 (depende do FIX-019 T-3..T-6)
  (proibe os 3 padroes; exige `contaDe`; mensagem de erro aponta a spec)

## Harness -- entidade certa no setup

- **T-6** -- escopo: `tests/e2e-quality/simulator.ts` -- fronteira: teste -- cobre: CA-5 -- wave: 3
  (`createTestUser({ ownerUserId })`: grava `owner_user_id`, `plan: 'solo'` e **nao** cria business)
- **T-7** -- escopo: `backend/src/modules/quality/quality-rules.ts` -- fronteira: produto -- cobre: CA-6, CA-7 -- wave: 3
  (`PapelDaPersona`, `validarPapelDaPersona`; `papel` no `PersonaLike` e obrigatorio em `validarPersona`)
- **T-8** -- escopo: `backend/src/modules/quality/quality-rules.test.ts` -- fronteira: teste -- cobre: CA-6, CA-7 -- wave: 3 (depende T-7)
  (papel coerente passa; atendente sem dono falha; dono com dono falha; persona sem `papel` falha)
- **T-9** -- escopo: `tests/e2e-quality/personas.json` -- fronteira: teste -- cobre: CA-7 -- wave: 4
  (`papel` nas 20 existentes + persona Jessica (atendente) + persona Joaquim (dono))

## Cenarios

- **T-10** -- escopo: `tests/e2e-quality/simulator.ts` -- fronteira: teste -- cobre: CA-8, CA-10 -- wave: 4
  (`seedClienteDoDono(userId, nome, phone)` -- nome/telefone explicitos, para provar vazamento por nome)
- **T-11** -- escopo: `tests/e2e-quality/config.ts` -- fronteira: teste -- cobre: CA-8, CA-9 -- wave: 4
  (`Scenario` union + metas `equipe-atendente` e `solo-negocio-do-dono`, `hybrid`)
- **T-12** -- escopo: `tests/e2e-quality/scenarios/conversational.ts` -- fronteira: teste -- cobre: CA-8, CA-9, CA-10 -- wave: 5 (depende T-6, T-10, T-11)
  (setup dos 2 donos + 2 colaboradores; `validarPapelDaPersona` no inicio; assercoes pos-conversa)
- **T-13** -- escopo: `tests/e2e-quality/judge.ts` + `autonomous-user.ts` -- fronteira: teste -- cobre: CA-8, CA-9 -- wave: 5
  (expectativa do cenario nos 2 pontos; instrucoes de 1a mensagem, continuacao e fallback)

## Validacao

- **T-14** -- escopo: rodada local -- fronteira: teste -- cobre: CA-8, CA-9 -- wave: 6 (depende T-12, T-13)
  (`bash scripts/dev.sh up -d` + `--single equipe-atendente` vermelho antes do FIX-019, verde depois; `--single solo-negocio-do-dono` verde)

## Definicao de pronto

- [ ] `grep -rn 'getBusiness(user' backend/src` -> 0 ocorrencias
- [ ] `spec-estrutura.test.ts` verde com as 30 `legacy: true`
- [ ] `propriedade.test.ts` verde (e falha se alguem reintroduzir o padrao)
- [ ] `createTestUser({ ownerUserId })` nao cria business (teste)
- [ ] cenario `equipe-atendente` vermelho sem o fix, verde com ele
- [ ] cenario `solo-negocio-do-dono` verde
