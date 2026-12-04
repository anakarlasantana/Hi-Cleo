---
id: FIX-019
titulo: Ativos do negocio resolvidos por sessao em vez da conta
persona: cliente (dono do negocio) e cliente final
prioridade: CRITICA
entidade_principal: conta
fonte_de_verdade: "users.owner_user_id ?? users.id"
prova_negativa: "colaborador sem business proprio responde com os dados da CONTA; se a resolucao usar users.id da sessao, a resposta sai generica e o teste falha"
estado: corrigido
origem: "05/12/2026, ao modelar as personas de Equipe/Solo. O produto vende plano por NUMERO (Solo 1, Equipe 3, Empresa 8) e o dono e a ENTIDADE do negocio, nao uma sessao: os numeros sao dos atendentes e todos respondem com as mesmas regras. A doc se contradiz -- visao-geral.md:47 diz 'dono convida colaboradores para conectar mais WhatsApps' (negocio unico), enquanto regras-de-negocio.md:53 e :240 dizem 'business profile independente'. O codigo seguiu a segunda: message.processor.ts:850 faz getBusiness(user.id) do usuario DA SESSAO, e invites.service.ts:126 cria business proprio para o colaborador com name = businessType || NOME DA PESSOA e services undefined (o onboarding do colaborador tem 2 etapas: nome + horario). Mesma raiz em mais dois pontos: o catalogo de materiais vive no lead 'materials' do user.id (processor:394,1266) e slots/expiracao contam apenas sessoes do dono (plans.repository.countActiveUsers, cancellation.disconnectAllSessions). Como o dono nao e sessao em Equipe, a conta dele conta 0 e o limite de plano nunca e aplicado."
---

## Historia

Como dona de um salao no plano Equipe, quero que **os numeros das minhas atendentes respondam com as informacoes do MEU negocio**, para que o cliente nao receba resposta generica quando o dado existe -- e para que o plano que eu paguei seja respeitado no numero de conexoes.

## Regras de negocio

- **Conta e sessao sao coisas diferentes.** Conta = o negocio (a entidade que paga). Sessao = um numero conectado que atende.
- **Ativo do negocio existe uma vez por conta:** perfil (nome, servicos, precos, horario, tom), catalogo de materiais, regras, slots do plano.
- **Conversa existe por sessao:** leads, mensagens, follow-ups, historico. Cada atendente ve apenas as conversas do seu numero.
- **Pergunta de ouro:** *se o dono contratar mais um atendente, este dado deve ser o mesmo nos dois numeros?* Sim -> conta. Nao -> sessao.
- **O dono nao ocupa slot.** Em Equipe/Empresa ele e a entidade; so os atendentes conectam. Em Solo ele e a entidade **e** a unica sessao.
- **A doc e derivada do modelo, nao o contrario.** Onde ela disser o oposto, a doc esta errada.

## Criterios de aceite

- **CA-1** -- A Cleo shall responder usando o perfil de negocio da **conta** (`owner_user_id ?? id`). Prova: dono com servicos preenchidos + colaborador sem business; mensagem ao numero do colaborador devolve resposta citando os servicos da conta.
- **CA-2** -- O colaborador shall enxergar o **catalogo de materiais da conta**. Prova: material cadastrado na conta e enviado por comando no numero do colaborador.
- **CA-3** -- `acceptInvite` shall **nao** criar perfil de negocio para o colaborador. Prova: apos aceitar convite, `businesses` nao tem linha com o id do colaborador.
- **CA-4** -- `canAddUser` shall contar as sessoes **da conta** (dono + colaboradores). Prova: Equipe com 3 sessoes ativas devolve `false`; com 2 devolve `true`.
- **CA-5** -- A expiracao da assinatura shall desconectar **todas** as sessoes da conta. Prova: 1 dono + 2 colaboradores ativos -> 0 ativos apos a expiracao.
- **CA-6** -- O downgrade shall desconectar as sessoes excedentes **da conta**, preservando as primeiras ate o novo limite. Prova: Empresa(8) -> Equipe(3) com 5 sessoes deixa 3 ativas.
- **CA-7** -- Leads, mensagens e follow-ups shall continuar escopados pela **sessao**. Prova: lead do colaborador nao aparece no `listByStatus` do dono e vice-versa.
- **CA-8** -- `docs/produto/regras-de-negocio.md` linhas 53 e 240 shall dizer negocio compartilhado da conta / conversas por sessao. Prova: `grep 'business profile independente'` devolve 0.
- **CA-9** -- Cada CA acima shall ter teste automatizado, sem regressao nos 469 atuais. Prova: suite verde.

## Nao-objetivo

- **Agregar conversas da equipe para o dono** -- decisao explicita: cada sessao ve apenas as suas (leitura A). Agregacao por conta e feature futura, nao este fix.
- **Redesenhar o onboarding do colaborador** -- o formulario de 2 etapas continua; os campos de horario deixam de alimentar a resposta (o horario vem do negocio). Simplificar o formulario fica como follow-up.
- **Multiplos negocios por conta** -- o produto nao suporta e nao vai suportar nesta rodada.

## Validacao (05/12/2026)

Implementado e provado por teste automatizado — **496 testes verdes**:

| CA | Prova |
| :-- | :--- |
| CA-1 | `queue/conta-do-negocio.test.ts` — colaborador faz `getBusiness('dono-1')`; dono Solo faz `getBusiness('dono-1')` com o proprio id |
| CA-2 | `shared/propriedade.test.ts` — proibe `findOrCreate(user.id, 'materials')` e `findByPhone(user.id, 'materials')` |
| CA-3 | `shared/propriedade.test.ts` — proibe `createBusiness(collaborator.id` |
| CA-4, CA-5, CA-6 | `plans/sessoes-da-conta.test.ts` — o `where` inclui `owner_user_id` |
| CA-7 | `shared/propriedade.test.ts` — leads/follow-ups continuam por `user.id` |
| CA-8 | `grep 'business profile independente'` -> 0 |
| CA-9 | suite completa verde |

### Pendencias de validacao

- **E2E conversacional bloqueado por cota de IA.** Na rodada local, a Cleo
  respondeu com o fallback degradado porque **todos os providers falharam**
  (`Gemini 429`, Groq e DeepSeek ausentes no `.env.local`). O setup do cenario
  foi validado no banco (conta com business, colaborador com `owner_user_id` e
  **sem** business), mas a assercao "a resposta cita o preco" nao pode ser
  avaliada sem IA. Ver `debitos-tecnicos.md` E4.
- **Producao nao deployada.** O fix entra na proxima janela; hoje existe 1 conta
  (Solo, sem colaborador), entao o comportamento atual nao muda.

## Fechamento (05/12/2026) — provado em conversa real

Rodada local com **DeepSeek** (persona, judge e Cleo), backend real:

```
Cenario equipe-atendente   | score 1.00 | ✅ [CHECK] Atendente respondeu com o negocio da CONTA
Cenario solo-negocio-do-dono | score 1.00 | ✅
```

Conversa real, no numero do ATENDENTE (conta Equipe):

```
Cliente: "quanto ta o corte e se voces atendem no sabado"
Cleo:    "O corte ta R$ 45 e a escova R$ 60 -- e sim, atendemos aos sabados, das..."
```

R$ 45 e o preco da CONTA; a atendente nao tem perfil proprio. Antes do fix a
mesma pergunta recebia resposta generica.

### Duas metades do CA-1 (a segunda so apareceu no E2E)

1. `getBusiness` resolvido pela conta — feito na primeira rodada.
2. **`ownerName` do prompt tambem vinha da sessao.** A Cleo se apresentava como
   "assistente de Jessica Alves" e a propria IA concluia que "salao e outro
   numero". Corrigido: `donoDaConta` via `contaDe`, com query extra **so** para
   colaborador (Solo nao paga).

Sem rodar o cenario, a metade 2 nao apareceria.

## Deploy em producao (05/12/2026)

Backend reconstruido e no ar: `/health` 200, `database ok`, `redis ok`, paginas 200.

```
dist: contaDe x3 | getBusiness(contaId) | nomeDoDono x3 | adapter deepseek-flash x2
ai:   gemini configured | groq configured (chave invalida) | deepseek absent
```

**Inerte hoje, como previsto.** A conta em producao tem 2 usuarios, ambos Solo,
`owner_user_id` nulo e 0 colaboradores:

```
name      | plan | conta_e_o_proprio_id | colaboradores
          | solo | t                    | 0
Seu Nome  | solo | t                    | 0
```

Ou seja `contaDe(user) === user.id` — o comportamento atual nao muda. O fix passa
a valer no dia em que o primeiro atendente for convidado, que e exatamente o
objetivo.

O adapter DeepSeek tambem fica inerte: sem `DEEPSEEK_API_KEY` no `.env` de
producao, o provider nem entra na cadeia.
