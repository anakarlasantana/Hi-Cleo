# Desenho — FEAT-001

## O estado que se quer poder produzir

```
Cleo pausada:

  landing ................ ✅ no ar (vitrine)
  /checkout .............. ✅ renderiza, formulario OCULTO
  POST /api/payments ..... ❌ 503 servico_pausado
  webhook Mercado Pago ... ✅ ativo (nao perder pagamento ja iniciado)
  WhatsApp (cliente) ..... ❌ silencio, mensagem SALVA
  WhatsApp (dono) ........ ❌ silencio, mensagem SALVA
  sessao Evolution ....... ✅ intacta (sem QR no retorno)
  affiliate-automation ... ✅ intacto (systemd, outro processo)
```

## Mecanismo: flag de ambiente

```ts
// backend/src/shared/config/env.ts
SERVICO_PAUSADO: z.coerce.boolean().default(false),
```

| Alternativa | Por que não |
| :--- | :--- |
| `docker compose stop` | derruba o site e **perde** as mensagens da janela |
| Bloquear o webhook no Caddy | zero código, mas a Evolution não faz replay → mensagem perdida |
| `logout` da Evolution | silencia, porém exige QR novo para voltar |
| Flag em tabela do banco | exige migração + cache; o `.env` já é o canal de configuração do projeto |
| Duas flags (`WHATSAPP` + `CHECKOUT`) | permite estado incoerente |

Env é lida no boot; trocar exige `docker compose up -d backend` (~10 s, **sem rebuild**). É o mesmo custo
de um restart normal e não perde estado (o BullMQ está no Redis).

## Os 5 pontos de enforcement

| # | Arquivo | Ponto | Ação |
| :-- | :--- | :--- | :--- |
| 1 | `message.processor.ts` | `handleUserWhatsAppMessage`, após `updateLastInteraction` | salva já foi feito → `return` |
| 2 | `message.processor.ts` | `handleSecretaryMessage`, após criar `ownerLead` | salva inbound (FIX-018) → `return` |
| 3 | `payment.controller.ts` | `POST /` | `503 { code: 'servico_pausado' }` |
| 4 | `checkout-content.tsx` | render | modo vitrine: planos + aviso, sem formulário |
| 5 | `page.tsx` (landing) | CTA | banner discreto de indisponibilidade |

Ponto único de decisão, para não repetir regra (mesmo padrão do `avaliarGuardaDeLoop`):

```ts
async function avaliarPausaDeAtendimento(
  container,
  { origem: 'cliente' | 'secretary', phone },
): Promise<boolean>
```

## Ordem: persistir, depois silenciar

```
1. lead criado / resolved
2. messages(inbound) gravado          ← NADA SE PERDE
3. last_interaction atualizado        ← entra em "sem resposta"
4. avaliarPausaDeAtendimento() → warn + return
```

Esse passo 3 é o que transforma a pausa em algo **compatível com o produto**: ao religar, as conversas da
janela aparecem como "assunto esfriou" e o dono decide o que fazer.

## ⚠️ Duas consequências assumidas

### a) PIX gerado antes da pausa

O webhook do MP fica ativo de propósito. Se alguém pagar um PIX criado minutos antes da pausa:

```
pagamento aprovado → conta ativada → comprador nao consegue onboardar (WhatsApp pausado)
```

Preferimos **receber e o acesso esperar** a recusar um pagamento. A janela é curta (PIX expira em ~30 min)
— conferir na retomada.

### b) `/ativacao` e `/conectar` ficam no ar e não funcionam

Dependem do WhatsApp. Sem aviso viram tela quebrada → o modo vitrine do checkout precisa alcançá-las, ou
as duas ganham o mesmo banner.

## Retomada

```bash
# .env do servidor
SERVICO_PAUSADO=false
docker compose -f docker-compose.prod.yml up -d backend
```

Nenhuma migração, nenhum dado a reparar. Painel /banco intactos.

## Observabilidade

```json
{"level":40,"module":"processor","origem":"cliente","pausado":true,
 "msg":"atendimento pausado: mensagem registrada sem resposta"}
```

A pausa precisa ser visível no log — silêncio indistinguível de bug foi o tema do BUG-016/FIX-010.
