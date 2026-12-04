# Specs — Hi Cleo

Este diretório guarda as specs de **implantação e configuração** do Hi Cleo em produção. Elas são
separadas das features de produto de propósito: `DEPLOY-NNN` é sobre **fazer o sistema existente
rodar de verdade** (infra, domínio, segredos, integrações externas), não sobre construir
comportamento novo.

> **Convenção:** `DEPLOY-NNN-<slug>/` com `requisito.md` (frontmatter + História + Regras +
> Critérios de aceite verificáveis + Não-objetivos), `desenho.md` (topologia, contratos, decisões e
> os *por quês*, riscos) e `tarefas.md` (T-n com escopo, fronteira, CA coberto e wave).
>
> O repo irmão `affiliate-automation` usa `FEAT-NNN` para features. A coabitação dos dois na mesma
> VPS está lá em `FEAT-028`.

## Onde o Hi Cleo está hoje (02/12/2026)

| Item | Estado |
| :--- | :--- |
| Produção | ❌ **não está no ar** |
| `.env` | ⚠️ em modo dev (`NODE_ENV=develop`, `CORS_ORIGIN=localhost`, `WEBHOOK_URL=host.docker.internal`) |
| Docker na VPS | ❌ `inactive` |
| DNS `hicleo.com.br` | ⚠️ registrado no Registro.br (NS `a.auto.dns.br`), **sem registro A** |
| `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` | ❌ vazio (cartão não tokeniza) |
| `REDIS_PASSWORD` | ❌ vazio |
| Compose de produção | ⚠️ publica `nginx` em `80:80/443:443` — colide com o Caddy do Affiliate |

## VPS alvo

```
Oracle VM.Standard.A1.Flex · sa-saopaulo-1 (arm64)
2 OCPU · 12 GB RAM · 48 GB disco (32 GB livres)
Caddy 2.6.2 no host (:80/:443) · Affiliate em systemd (:3000)
```

## As specs, em ordem de dependência

| # | Spec | Resolve | Depende de |
| :-- | :--- | :--- | :--- |
| 1 | [DEPLOY-001](DEPLOY-001-infraestrutura-base-docker-e-rede/requisito.md) — Infraestrutura base, Docker e rede | Docker inexistente; `nginx` ocupando 80/443 | — |
| 2 | [DEPLOY-002](DEPLOY-002-isolamento-de-memoria-e-limites/requisito.md) — Isolamento de memória e limites | `app-db` 256 MB; pico de build 3,6 GB | 001 |
| 3 | [DEPLOY-003](DEPLOY-003-dominio-tls-e-cloudflare/requisito.md) — Domínio, TLS e Cloudflare | `hicleo.com.br` sem registro A | 001 |
| 4 | [DEPLOY-004](DEPLOY-004-variaveis-de-ambiente-de-producao/requisito.md) — Variáveis de ambiente | `.env` em modo dev | 002, 003 |
| 5 | [DEPLOY-005](DEPLOY-005-integracoes-mercado-pago-e-whatsapp/requisito.md) — Mercado Pago e WhatsApp | Public key vazia; instância `secretary` | 004 |
| 6 | [DEPLOY-006](DEPLOY-006-go-live-e-validacao-ponta-a-ponta/requisito.md) — Go-live e validação | Provar a jornada completa | 005 |
| 7 | [DEPLOY-007](DEPLOY-007-conexao-da-secretary-sem-tunel-ssh/requisito.md) — Conexão da `secretary` sem túnel SSH | **corrigido** · `/admin/conectar` + 18 testes · 404 sem token validado em produção | 006 |
| — | [DEPLOY-008](DEPLOY-008-ambiente-de-teste-mercado-pago/requisito.md) — Ambiente de teste do Mercado Pago | **em-revisao** — script + aviso no checkout + 10 testes feitos; falta rodar com sandbox real | 005 |

## Correções de bugs encontrados em teste real (FIX)

Estas nasceram de um teste ponta a ponta em produção (04/12/2026: pagamento aprovado → ativação →
onboarding), não de planejamento. Cada uma tem `requisito` / `desenho` / `tarefas`.

| Spec | Bug | Estado |
| :--- | :--- | :--- |
| [FIX-001](FIX-001-qr-code-apos-ativacao/requisito.md) | QR Code nunca era gerado — `user_id` chegava `undefined` (`as unknown as ActivationCode`) e `used` era rejeitado | **corrigido** · validado em produção |
| [FIX-002](FIX-002-numero-e-link-de-conexao/requisito.md) | Número da Cleo hardcoded na tela e link `/conectar` sem `?code=` | **corrigido** · 13 testes |
| [FIX-003](FIX-003-nome-do-dono-e-placeholders/requisito.md) | `"Seu Nome"` gravado como nome real; `pushName` do WhatsApp nunca chegava ao onboarding | **corrigido** · 27 testes |
| [FIX-004](FIX-004-credencial-groq-invalida/requisito.md) | Fallback de IA com chave inválida e invisível até falhar | **corrigido** (health) · chave é ação do operador |
| [FIX-005](FIX-005-follow-up-nao-acompanha-clientes/requisito.md) | Follow-up nunca acompanha clientes (`follow_ups = 0`) — `NULL < timestamp` e cast camelCase | **corrigido** · log `varri N, M qualificado(s)` |
| [FIX-006](FIX-006-dono-nao-e-lead/requisito.md) | O dono virava lead dele mesmo e entrava em "sem resposta" | **corrigido** · 5 listagens filtradas |
| [FIX-007](FIX-007-casts-camelcase-restantes/requisito.md) | 16 casts `as unknown as` nos repositories (cancellation, invites, rules, onboarding, webhooks) | **corrigido** · 0 casts restantes · 22 testes |
| [FIX-008](FIX-008-negocio-gravado-errado/requisito.md) | Onboarding gravava `name`/`type`/`services` com o mesmo texto | **corrigido** |
| [FIX-009](FIX-009-sessao-dessincronizada/requisito.md) | Sessão `disconnected` no banco x `open` na Evolution — atendimento cai em silêncio | **corrigido** · reconciliação bidirecional |
| [FIX-010](FIX-010-descarte-silencioso-de-mensagem/requisito.md) | `if (!session) return` descartava sem nenhum rastro no log | **corrigido** |
| [FIX-011](FIX-011-lead-sem-interacao-invisivel/requisito.md) | Lead com `last_interaction` NULL invisível em "sem resposta" | **corrigido** · 4 testes |
| [FIX-012](FIX-012-numero-da-plataforma-nao-e-cliente/requisito.md) | A própria Cleo e o dono apareciam como clientes | **corrigido** · 3 testes |
| [FIX-013](FIX-013-saneamento-de-dados-de-teste/requisito.md) | Dados de teste poluindo a leitura da produção | **script pronto** · dry-run feito, `--apply` pendente |
| [FIX-014](FIX-014-loop-com-auto-resposta/requisito.md) | Cleo em loop com a saudação automática do WhatsApp | **corrigido** · silêncio em 48 ms |
| [FIX-015](FIX-015-template-sem-placeholder/requisito.md) | Template de ativação fazia gravar rótulo como dado | **corrigido** · template com colchetes |
| [FIX-016](FIX-016-saudacao-com-identidade-da-cleo/requisito.md) | A Cleo não se apresentava — só "sou a assistente" | **corrigido** · "Sou a Cleo, a assistente de X" |
| [FIX-017](FIX-017-guarda-de-loop-no-caminho-do-dono/requisito.md) | Guarda de loop faltava no caminho do dono — loop continuava | **corrigido** · 3 testes |
| [FIX-018](FIX-018-inbound-do-dono-no-onboarding/requisito.md) | Inbound do dono não era persistido durante o onboarding (3 `return` antes da gravação) | **corrigido** · 2 testes |
| [FIX-019](FIX-019-ativos-da-conta-e-conversas-da-sessao/requisito.md) | Ativos do **negócio** (perfil, catálogo, slots) resolvidos por **sessão** em vez da conta — colaborador responde genérico e limite de plano nunca aplica | **em-revisao** · 496 testes · E2E bloqueado por cota de IA |

### Capacidades operacionais

| Spec | O que entrega | Estado |
| :--- | :--- | :--- |
| [FEAT-001](FEAT-001-pausa-do-servico/requisito.md) | Pausa do serviço com um comando: WhatsApp silenciado (mensagem salva), checkout em vitrine, webhook de pagamento ativo, sessão intacta | **corrigido** · validado em produção (503 + vitrine + sessão `active`) · 6 testes |

### Suíte de qualidade assistida por IA

| Spec | O que resolve | Estado |
| :--- | :--- | :--- |
| [TEST-001](TEST-001-e2e-personas-com-proximos-passos/requisito.md) | 4 bugs passaram pelos 17 E2E: `expectativaProximoPasso` chegando ao judge, pré-filtro determinístico e cenários do dono | **parcial** — premissa corrigida (o judge já tinha 5 dimensões); persona→prompt e pré-filtro feitos; 3 cenários pendentes |
| [TEST-002](TEST-002-guardas-de-propriedade-no-harness/requisito.md) | Guardas para não testar a entidade errada: vocabulário conta × sessão, gate de frontmatter na spec, `propriedade.test.ts` e `validarPapelDaPersona` | **em-revisao** · guardas L1-L4 prontas; cenarios pendentes de rodada verde |

> **Regra adotada:** bug encontrado em teste entra em `docs/tecnico/bugs-producao.md` no mesmo momento,
> e a correção gera uma spec `FIX-NNN` + teste. Ver `bugs-producao.md`.

> **Foco atual: colocar o fluxo completo em produção.** DEPLOY-001 a 006 são o caminho crítico.
> DEPLOY-007 está em **backlog** — o túnel SSH do DEPLOY-005 resolve a conexão da Cleo hoje.
> DEPLOY-008 resolve o **BUG-001**: cartão de teste contra credencial de produção dá
> `bin_not_found` (ver `docs/tecnico/bugs-producao.md`).
> ⚠️ **Bloqueio externo (DEPLOY-003):** `hicleo.com.br` e `www.hicleo.com.br` ainda **sem registro DNS**
> no Registro.br. Enquanto isso o serviço roda em `https://hicleo.147-15-55-124.sslip.io`. Falta só
> apontar `A @` e `A www` para `147.15.55.124` — o Caddy emite o certificado sozinho na propagação.
> Ver `docs/tecnico/deploy-producao.md` §9.7.

## Arquitetura alvo (resumo)

```
Cloudflare (proxy ON) ── SSL, cache, DDoS
   │
   ▼
Caddy :443 (host)
   ├── hicleo.com.br
   │     ├── /api/*       → 127.0.0.1:3101  (backend)
   │     ├── /webhooks/*  → 127.0.0.1:3101  (backend)
   │     └── /*           → 127.0.0.1:3100  (frontend)
   ├── www.hicleo.com.br  → 301 → apex
   └── 147-15-55-124.sslip.io → 127.0.0.1:3000  (Affiliate, DNS Only)
```

**API no apex** (`hicleo.com.br/api/*`): mesma origem, sem CORS, um certificado.

## Regras transversais (valem em todas as specs)

1. **`WEBHOOK_URL` é interno.** `validateInternalOrigin` (`backend/src/shared/middleware/security.ts:63-77`)
   responde **403** para origem fora de `172.*/10.*/192.168.*/127.0.0.1`. Expor
   `/webhooks/evolution` pelo Cloudflare derruba a Cleo.
2. **`NEXT_PUBLIC_API_URL` sem `/api`.** Os `services/` já prefixam (`apiRequest("/api/payments")`);
   colocar `/api` gera `/api/api/...` → 404.
3. **Nenhum container publica 80/443.** O Caddy é a única entrada.
4. **`NEXT_PUBLIC_*` exige rebuild.** Trocar domínio depois = `docker compose build frontend`.
5. **O Affiliate tem prioridade.** `OOMScoreAdjust=-900` (ver FEAT-028 no repo irmão).
