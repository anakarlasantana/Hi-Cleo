---
id: FIX-016
titulo: A Cleo nao se apresentava -- dizia apenas "sou a assistente"
persona: cliente final (quem manda mensagem para o negocio)
prioridade: MEDIA
origem: "05/12/2026. O fallback de resposta ao cliente era 'Ola! Sou a assistente de ${ownerName}', sem o nome do produto. Quando ownerName era placeholder, saia 'Sou a assistente de Seu Nome' -- a marca do produto desaparecia e o cliente recebia um texto quebrado. Com o FIX-008 corrigindo a gravacao, o dado novo fica certo, mas o texto continua nao identificando a Cleo."
estado: corrigido
legacy: true
---

## Historia

Como cliente final de um negocio que usa a Hi Cleo, quero **saber com quem estou falando**, para
confiar no atendimento que recebo.

## Regras de negocio

- **O nome do produto e fixo: Cleo.** Nao vem de configuracao; e a persona.
- **O nome do negocio e dinamico e opcional.** Se nao for utilizavel (placeholder, telefone, vazio),
  a frase omite -- melhor sem nome do que com "Seu Nome".
- **Tres tons, uma identidade.** Formal, casual e padrao todos nomeiam a Cleo.

## Criterios de aceite

- **CA-1** -- As tres variantes de fallback shall citar a Cleo. Prova: `saudacao-cle.test.ts` -- 3
  variantes verificadas.
- **CA-2** -- Com nome de negocio valido, a frase shall ser "Sou a Cleo, a assistente de {negocio}".
  Prova: teste com nome real.
- **CA-3** -- Com `ownerName` placeholder, a saudacao shall omitir o nome -- nunca "assistente de
  Seu Nome". Prova: teste com "Seu Nome", "[seu nome]" e telefone.
- **CA-4** -- Producao: cliente real recebeu o texto correto. Prova: 05/12/2026 14:17 -- lead
  Jessica Albuquerque, outbound "Ola! Sou a Cleo, a assistente. Ja anotei seu contato...".

## Nao-objetivo

- Configurar o nome da persona por cliente (white-label). A Cleo e a marca do produto.
- Reescrever todos os textos do produto. So os fallbacks de primeiro contato.
