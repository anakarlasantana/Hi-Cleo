---
id: FIX-003
titulo: Nome do dono vem do WhatsApp e placeholders do template nao viram dado
persona: cliente (dono do negocio)
prioridade: ALTA
origem: "04/12/2026, onboarding real. A Cleo respondeu 'Vi que seu nome e Seu Nome -- posso te chamar assim?'. O template de ativacao pede 'ATIVAR-XXXX | Seu Nome | Seu Negocio | Servicos que oferece | Horario de atendimento'; quando a pessoa manda o texto como esta, o parser aceita os rotulos como dado. Gravado em onboarding_states: {\"nome\":\"Seu Nome\",\"servicos\":\"Servicos que oferece\"}. O mesmo onboarding nunca usou o pushName (nome do perfil WhatsApp), embora o webhook ja o entregue e ele seja usado em todos os fluxos de cliente."
estado: corrigido
legacy: true
---

## História

Como cliente fazendo o onboarding, quero que a Cleo **me chame pelo nome que já aparece no meu WhatsApp** e **não trate o texto de exemplo como resposta**, para não ver "seu nome é Seu Nome" nem ter meu perfil salvo com dados falsos.

## Regras de negócio

- **O nome do WhatsApp é a melhor sugestão disponível.** O `pushName` chega no webhook e já é usado em todos os fluxos de cliente (`buildGreetingReply`, `buildNewLeadNotice`, `leadService.findOrCreate`). No onboarding do dono era o único lugar onde ele era ignorado.
- **Prioridade explícita:** `pushName` → `nome_confirmado` → `nome` da ativação. Cada candidato passa pelo filtro antes de virar sugestão.
- **Rótulo de template não é dado.** `"Seu Nome"`, `"Seu Negócio"`, `"Serviços que oferece"`, `"Horário de atendimento"` são instruções, não respostas. Aceitá-los grava dado falso que só aparece dias depois.
- **Telefone não é nome.** `+5511999999999` no campo de nome não serve para tratar ninguém.
- **Sem nome utilizável, pergunte.** Melhor "Pra começar, como posso te chamar?" do que confirmar um placeholder.

## Critérios de aceite

- **CA-1** — `nomeUtilizavel()` shall devolver `undefined` para: string vazia, `"Seu Nome"`,
  `"Seu Negócio"`, `"Serviços que oferece"`, `"Horário de atendimento"`, `"nome"`, `"NOME"` e telefones.
  prova: `unit:src/modules/onboarding/onboarding.service.test.ts`
- **CA-2** — `nomeUtilizavel()` shall devolver o valor para nomes reais (`"Ana Karla"`, `"João"`).
  prova: `unit:onboarding.service.test.ts`
- **CA-3** — `handleIntroConfirmation` shall priorizar `pushName` sobre `nome_confirmado` e `nome`.
  prova: `unit:onboarding.service.test.ts` (pushName presente + nome placeholder → sugere pushName)
- **CA-4** — `handleSecretaryMessage` shall receber e repassar `pushName` ao
  `onboardingService.processMessage`.
  prova: `unit:src/modules/queue/message.processor` (pushName chega ao service)
- **CA-5** — Com `pushName` placeholder e sem nome confirmado, o onboarding shall perguntar
  "como posso te chamar?" em vez de confirmar o placeholder.
  prova: `unit:onboarding.service.test.ts`
- **CA-6** — O fluxo de cliente (`handleUserWhatsAppMessage`) shall permanecer inalterado.
  prova: `unit:message.processor.test.ts` + `message.processor.multi-intent.test.ts` (existentes)

## Não-objetivos

- Não muda as 5 perguntas do onboarding.
- Não corrige registros já gravados com placeholder (tarefa de saneamento separada em `tarefas.md`).
- Não altera o parser de IA da ativação (a guarda é na leitura do nome, não no parse).
- Não muda `leadService` nem notificações de cliente.
