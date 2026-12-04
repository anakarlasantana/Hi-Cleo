---
id: FIX-001
titulo: QR Code nunca era gerado apos a ativacao
persona: cliente (dono do negocio)
prioridade: CRITICA
origem: "04/12/2026, teste real de ponta a ponta. Depois de pagar (R$ 89,90 aprovado) e concluir o onboarding pelo WhatsApp, o usuario abria /conectar?code=... e a tela ficava em 'Gerando QR Code...' para sempre. Medido em producao: GET /api/activation/slots/ATIVAR-9S5G -> 404 'Codigo invalido' e GET /api/activation/qrcode/ATIVAR-9S5G -> 403 'Codigo sem vinculo de proprietario', para QUALQUER codigo (novo ou usado). Causa raiz: activation.repository.ts devolvia a linha crua do Drizzle com `as unknown as ActivationCode`, entao `user_id` chegava undefined -- Drizzle devolve camelCase (userId) e o port espera snake_case. O mesmo bug ja havia sido corrigido em toUser e nunca em ActivationCode. Havia ainda um segundo bloqueio: o endpoint rejeitava codigo `used`, mas o usuario ativa ANTES de conectar, entao o codigo sempre esta used nessa tela."
estado: corrigido
legacy: true
---

## História

Como cliente que acabou de pagar e concluir o onboarding, quero **abrir a tela de conexão e ver o QR Code**, para conseguir vincular meu WhatsApp e começar a usar a Cleo — hoje a tela carrega para sempre e eu fico sem o produto que paguei.

## Regras de negócio

- **`used` significa "ativação concluída", não "código inválido".** O fluxo normal é: ativa pelo WhatsApp → **depois** abre `/conectar`. Logo, nessa tela o código **sempre** está `used`. Rejeitar ali torna a conexão impossível por construção.
- **A proteção real é outra:** ownership (`user_id` presente) + assinatura ativa + limite de conexões do plano. Essas três continuam valendo.
- **O repository mapeia explicitamente.** O `.harness/instructions.md` do projeto já proíbe `as unknown as Type`: Drizzle devolve camelCase e os ports usam snake_case. Sem o mapa, todo campo com nome composto chega `undefined` — e o sintoma aparece longe da causa.
- **Falha de `slots` é cosmética.** O contador de vagas não deve impedir a geração do QR; hoje ele zera o `code` no frontend e trava a tela em `loading`.
- **`loading` precisa ter fim.** Qualquer estado de carregamento com timeout ausente vira "carrega para sempre" quando a API responde erro que o componente não trata.

## Critérios de aceite

- **CA-1** — `DrizzleActivationRepository` shall mapear camelCase → snake_case em `createCode`,
  `findValidCode`, `findCodeByValue` e `findByUserId`, sem `as unknown as`.
  prova: `unit:src/modules/activation/activation.repository.test.ts` (5 testes)
- **CA-2** — `findCodeByValue` shall devolver `user_id` preenchido quando a coluna `user_id` existe no banco.
  prova: `unit:activation.repository.test.ts` — "findCodeByValue devolve user_id (não undefined)"
- **CA-3** — `GET /api/activation/qrcode/:code` shall **aceitar** código com `used = true` quando o
  usuário dono tem `subscription_status = 'active'` e há vaga no plano.
  prova: `unit:activation.controller.test.ts` — "gera o QR mesmo com código já usado"
- **CA-4** — O mesmo endpoint shall continuar recusando: código inexistente (404), código sem
  `user_id` (403), assinatura inativa (403) e plano lotado (403).
  prova: `unit:activation.controller.test.ts` (cenários existentes mantidos)
- **CA-5** — `GET /api/activation/slots/:code` shall responder os slots para código já usado do
  próprio dono (hoje devolve 404 por causa do CA-1).
  prova: `manual:curl /api/activation/slots/<codigo usado> → 200`
- **CA-6** — No frontend, falha ao buscar `slots` shall **não** impedir a tentativa de gerar o QR
  (o `code` não pode virar `null` por causa de `slotsError`).
  prova: `manual:bloquear /api/activation/slots no DevTools → QR ainda é solicitado`
- **CA-7** — Após o deploy, um código real usado shall gerar QR em produção.
  prova: `manual:curl /api/activation/qrcode/<codigo usado> → 200 com base64`
- **CA-8** — Suíte completa shall permanecer verde (282 testes) com os novos casos.
  prova: `unit:npx vitest run`

## Não-objetivos

- Não muda o fluxo de pagamento nem a criação do código.
- Não altera o limite de conexões por plano.
- Não cria a página `/admin/conectar` (isso é DEPLOY-007).
- Não corrige o link sem `?code=` da mensagem de onboarding (é FIX-002).
- Não trata o número hardcoded na tela (FIX-002).
