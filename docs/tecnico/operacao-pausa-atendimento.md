# Operação — pausa do atendimento (FEAT-001)

> Runbook. Para o **porquê** e as alternativas descartadas, ver
> `spec/FEAT-001-pausa-do-servico/desenho.md`.

## O que a pausa faz

| Área | Com `SERVICO_PAUSADO=true` |
| :--- | :--- |
| Landing, `/termos`, `/health` | ✅ no ar |
| `/checkout` | ✅ renderiza em **vitrine** — planos visíveis, formulário oculto |
| CTA da landing | ✅ troca "Assinar agora" por "Vendas pausadas" |
| `POST /api/payments` | ❌ **503** `{ code: 'servico_pausado' }` |
| Webhook do Mercado Pago | ✅ **ativo** (PIX já gerado não se perde) |
| WhatsApp (cliente e dono) | ❌ silêncio — **mas a mensagem é salva** |
| Sessão do WhatsApp | ✅ **intacta** (religar não exige QR) |
| `affiliate-automation` | ✅ intacto (systemd, fora do compose) |

## Ligar

```bash
cd /opt/hi-cleo

# 1. liga a flag (idempotente)
sudo sed -i 's/^SERVICO_PAUSADO=.*/SERVICO_PAUSADO=true/' .env \
  || echo 'SERVICO_PAUSADO=true' | sudo tee -a .env

# 2. recria só o backend (~10 s, sem rebuild)
sudo docker compose -f docker-compose.prod.yml up -d backend
```

## Verificar (5 comandos)

```bash
B=https://hicleo.com.br          # ou o host atual

curl -s -o /dev/null -w '%{http_code}\n' $B/health          # 200
curl -s -o /dev/null -w '%{http_code}\n' $B/                # 200
curl -s -o /dev/null -w '%{http_code}\n' $B/checkout        # 200 (vitrine)

# deve ser 503 com code servico_pausado
curl -s -X POST $B/api/payments -H 'content-type: application/json' \
  -d '{"planName":"solo","billingPeriod":"monthly","email":"x@x.com","method":"pix"}'

# log deve mostrar pausado:true ao receber mensagem
sudo docker compose -f docker-compose.prod.yml logs backend --since 5m | grep pausado
```

## Religar

```bash
cd /opt/hi-cleo
sudo sed -i 's/^SERVICO_PAUSADO=.*/SERVICO_PAUSADO=false/' .env
sudo docker compose -f docker-compose.prod.yml up -d backend
```

## Conferir depois de religar

1. **Mensagens da janela** — perguntar à Cleo "tenho mensagens sem resposta?". Tudo que chegou
   durante a pausa está em `leads`/`messages` e aparece na lista (o `last_interaction` foi atualizado).
2. **Pagamentos aprovados na janela** — `select * from payments where created_at > '<inicio da pausa>'`.
   Se houve PIX pago, a conta foi ativada pelo webhook, mas o comprador não conseguiu fazer o
   onboarding: entrar em contato.
3. **Sessão do WhatsApp** — `select status from whatsapp_sessions` deve estar `active`. Se estiver
   `disconnected`, o monitor reativa no próximo ciclo (FIX-009); se a Evolution tiver caído, é QR novo.

## Limitações conhecidas

- **Mensagem de ativação (`ATIVAR-XXXX`) durante a pausa não é registrada.** Ela é tratada antes de
  existir lead/usuário, então não há onde persistir. Com o checkout pausado junto (decisão C3) não há
  novos compradores na janela; compradores anteriores precisam ser conferidos no item 2 acima.
- **Não há agendamento.** A pausa é manual e vale até ser desligada.
- **Não notifica os clientes finais.** Se a janela for longa, é comunicação ativa — decisão do dono.
