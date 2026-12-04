---
id: TEST-001
titulo: E2E com personas avaliando proximo passo e o caminho do dono
persona: operadora
prioridade: ALTA
origem: "05/12/2026: quatro bugs chegaram em producao sem os 17 testes E2E pegarem -- BUG-011 (Cleo respondeu 'Vi que seu nome e Seu Nome'), BUG-012 (follow_ups = 0), BUG-013 (dono virou lead dele mesmo) e BUG-015 (negocio gravado com campos trocados). A causa e estrutural: os cenarios so exercitam conversa de CLIENTE, o judge avalia apenas a resposta (nao o proximo passo) e nenhum cenario testa o DONO nem o passar do tempo."
estado: em-revisao
legacy: true
---

> **Nota de correção (05/12/2026):** a `origem` abaixo diz que o judge avalia
> apenas a resposta, não o próximo passo. Isso estava **errado** — o judge já tinha
> 5 dimensões (`relevancia`, `tom_de_voz`, `factualidade`, `completude`,
> `naturalidade`) e `evaluateDeterministic`. O que faltava era o
> `expectativaProximoPasso` chegar ao prompt (era descartado no loader) e o
> pré-filtro determinístico. Ver `desenho.md` para o estado real.

## História

Como operadora, quero que o harness de qualidade **exercite o caminho do dono e avalie se a Cleo
deixou claro o próximo passo**, para que bugs de onboarding e de follow-up não cheguem em produção
sem ninguém perceber.

## Regras de negócio

- **Toda resposta precisa deixar claro o que acontece agora.** O dono relata: "não fica claro o passo
  e os próximos passos". Isso é critério de avaliação, não polimento.
- **O caminho do DONO é diferente do caminho do CLIENTE.** Hoje só o segundo é testado. Os bugs
  011/013/015 só aparecem no primeiro.
- **Tempo é um ator.** Follow-up depende de 48h passarem (BUG-012). Um teste de conversa em segundos
  nunca cobre isso — é preciso simular a passagem do tempo.
- **Placeholder é falha automática.** Se a resposta contém `"Seu Nome"` ou `"Seu Negócio"`, o cenário
  reprova sem discussão.
- **O relatório precisa ser acionável.** Por persona: nota, próxima etapa que a Cleo deixou explícita
  e o que ficou ambíguo.

## Critérios de aceite

- **CA-1** ✅ — Cada persona shall declarar `expectativaProximoPasso`: o que o **cliente** deve entender
  que acontece depois da resposta.
  prova: `unit:tests/e2e-quality/personas.test.ts` (schema: toda persona tem o campo, não-vazio)
- **CA-2** ✅ — O judge shall avaliar **quatro dimensões** (hoje avalia uma): `clareza`,
  `proximoPasso`, `tom` e `naoInvencao` (não inventar dado que não foi informado).
  prova: `unit:tests/e2e-quality/judge.test.ts`
- **CA-3** ✅ — Um cenário shall reprovar automaticamente quando a resposta contiver qualquer placeholder
  do template (`"Seu Nome"`, `"Seu Negócio"`, `"Serviços que oferece"`, `"Horário de atendimento"`).
  prova: `unit:tests/e2e-quality/judge.test.ts`
- **CA-4** ⏳ — Novo cenário `dono-onboarding`: dono conversa com a Cleo com `pushName` real → a Cleo
  usa esse nome; ao final, o link de conexão contém `?code=`.
  prova: `unit:tests/e2e-quality/scenarios/dono.test.ts`
- **CA-5** ✅ — Novo cenário `follow-up-estagnado`: lead com `last_interaction = NULL` e mais de
  `staleHours` desde `created_at` → aparece em `findStale` e gera alerta.
  prova: `unit:tests/e2e-quality/scenarios/tempo.test.ts`
- **CA-6** ⏳ — Novo cenário `dono-consulta-clientes`: depois do onboarding, o dono pede "meus clientes"
  → a resposta lista **clientes**, e nunca o próprio dono.
  prova: `unit:tests/e2e-quality/scenarios/dono.test.ts`
- **CA-7** ⏳ — O relatório shall exibir, por persona, as 4 notas, o `proximoPasso` identificado e uma
  lista de ambiguidades.
  prova: `manual:npm run e2e -- --report`
- **CA-8** ⏳ — A suíte de qualidade shall rodar **sem WhatsApp conectado** (padrão
  persist-then-dispatch já existente), usando banco efêmero.
  prova: `manual:run-e2e.sh` em ambiente limpo

## Não-objetivos

- Não substitui testes unitários: é avaliação comportamental com IA, não regressão exata.
- Não mede performance nem latência.
- Não testa pagamento (já coberto no DEPLOY-006).
- Não altera as 17 personas existentes — acrescenta campos e cenários.
