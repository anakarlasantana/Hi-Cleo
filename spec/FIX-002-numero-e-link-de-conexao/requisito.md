---
id: FIX-002
titulo: Numero da Cleo hardcoded e link de conexao sem codigo
persona: cliente (dono do negocio)
prioridade: ALTA
origem: "04/12/2026, teste real de ativacao. (1) A tela /ativacao exibia '(48) 99999-9999' enquanto o botao do WhatsApp apontava para o numero certo: o texto vinha de uma constante hardcoded (const FORMATTED_PHONE_NUMBER) e o link do env NEXT_PUBLIC_SECRETARY_PHONE -- dois valores na mesma tela. O mesmo numero falso aparecia em info-badges, page-shell, trial-section e na pagina de Termos (documento legal). (2) A mensagem final do onboarding mandava para ${env.SITE_URL}/conectar SEM ?code=, entao ao clicar o usuario caia em 'Codigo de ativacao nao encontrado' e nunca chegava ao QR."
estado: corrigido
legacy: true
---

## História

Como cliente que acabou de ativar, quero **ver o número correto da Cleo e receber um link que já abre a tela de conexão com o meu código**, para não cair numa tela de erro nem falar com um número que não existe.

## Regras de negócio

- **Um número, uma fonte.** O que aparece na tela e o que o `wa.me` usa têm que vir do **mesmo** `NEXT_PUBLIC_SECRETARY_PHONE`. Hoje são dois valores diferentes.
- **Sem número configurado, o bloco é omitido.** Mostrar `(48) 99999-9999` é pior que não mostrar nada: o cliente tenta falar com um número inexistente.
- **Documento legal com contato errado é risco real.** A página de Termos informa o contato do DPO — apontar para um telefone que não existe compromete o canal de exercício de direitos (LGPD).
- **Todo link para `/conectar` carrega o `?code=`.** Sem isso a tela responde "Código de ativação não encontrado".
- **O código é a identidade nessa etapa.** O link da mensagem final do onboarding e o link da mensagem de "conexão caiu" precisam do código do usuário.

## Critérios de aceite

- **CA-1** — Nenhum telefone da Cleo shall estar hardcoded em `frontend/app`, `frontend/components`,
  `frontend/lib` ou `frontend/services` (exceto comentários e placeholder de input).
  prova: `unit:grep -rn '48999999999|5511999999999|48) 99999' frontend/app frontend/components frontend/lib frontend/services`
- **CA-2** — `frontend/lib/secretary-phone.ts` shall expor `secretaryPhone()`, `secretaryPhoneDisplay()`
  e `secretaryWhatsAppLink()`, todos derivados de `NEXT_PUBLIC_SECRETARY_PHONE`.
  prova: `unit:frontend/lib/secretary-phone.ts`
- **CA-3** — Na `/ativacao`, o número exibido shall ser igual ao número do link do WhatsApp.
  prova: `manual:abrir /ativacao e comparar texto com o href do botão`
- **CA-4** — Sem `NEXT_PUBLIC_SECRETARY_PHONE`, os blocos de ajuda/contato shall ser **omitidos**
  (não exibir número falso).
  prova: `manual:build sem a env → bloco de Ajuda e linha de WhatsApp nos Termos ausentes`
- **CA-5** — A mensagem final do onboarding shall conter `${SITE_URL}/conectar?code=<código>`.
  prova: `unit:onboarding.service.test.ts` + `manual:ler a mensagem no WhatsApp`
- **CA-6** — A mensagem de "conexão caiu" do `connection-monitor` shall conter o mesmo link com código.
  prova: `unit:connection-monitor.cron` (link montado com o código do usuário)
- **CA-7** — Quando o usuário não tiver código (caso raro), o link cai para `/conectar` sem quebrar.
  prova: `unit:onboarding.service.test.ts` (repo devolve null)

## Não-objetivos

- Não muda o layout das telas, só a origem do dado.
- Não valida se o número está ativo no WhatsApp (isso é operação).
- Não corrige o QR Code em si (é FIX-001).
- Não altera o texto das mensagens além do link.
