---
id: FIX-015
titulo: Template de ativacao faz o comprador gravar rotulo como dado
persona: cliente (dono do negocio)
prioridade: MEDIA
origem: "05/12/2026. O template pedia 'ATIVAR-XXXX | Seu Nome | Seu Negocio | Servicos que oferece | Horario de atendimento' sem marcar o que era substituivel. Em producao, users.name ficou 'Seu Nome' e businesses ficou com name=services='Engenheira de software'. O FIX-003 criou a guarda que rejeita o placeholder no parser, mas o texto continua convidando ao erro: a guarda protege o banco, nao ensina o comprador."
estado: corrigido
legacy: true
---

## Historia

Como cliente que acabou de pagar, quero **entender exatamente o que preciso substituir** na mensagem de ativacao, para nao mandar o texto de exemplo e ficar com o cadastro errado.

## Regras de negocio

- **Placeholder tem que parecer placeholder.** `[seu nome]` e inequivoco; `Seu Nome` parece instrucao.
- **Instrucao explicita.** Dizer que os colchetes tambem devem ser apagados.
- **Defesa em profundidade.** Alem do texto, o parser rejeita a forma entre colchetes, parenteses e
  angulos -- quem copiar literalmente nao grava rotulo.
- **Prevenir o loop na origem.** Avisar sobre saudacao automatica do WhatsApp Business na propria
  tela de ativacao.

## Criterios de aceite

- **CA-1** -- O template shall usar colchetes nos tres pontos onde aparece. Prova:
  `activation-content.tsx`, `activation-steps.tsx` e `activation.controller.ts` (message_template).
- **CA-2** -- A tela shall instruir a apagar os colchetes. Prova: texto "Substitua o que esta entre
  colchetes com seus dados -- apague os colchetes tambem".
- **CA-3** -- `PLACEHOLDER_RE` shall rejeitar a forma entre `[]`, `()` e `<>`. Prova:
  `nome-utilizavel.test.ts` -- 10 casos novos (44 testes no arquivo).
- **CA-4** -- A tela de ativacao shall avisar sobre mensagem de saudacao e de ausencia. Prova:
  bloco de aviso em `activation-steps.tsx`.

## Nao-objetivo

- Reescrever o parser para ignorar campos vazios. O formato com `|` continua sendo a fonte de
  verdade; o problema era o rotulo, nao o separador.
