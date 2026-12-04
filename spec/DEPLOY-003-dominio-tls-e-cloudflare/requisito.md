---
id: DEPLOY-003
titulo: Dominio, TLS e Cloudflare
persona: operadora
prioridade: CRITICA
origem: "02/12/2026: hicleo.com.br esta registrado no Registro.br (NS a.auto.dns.br / b.auto.dns.br) mas nao tem registro A — nenhum dos hosts resolve. O Caddy 2.6.2 ja roda no host com Let's Encrypt (acme-v02) servindo o Affiliate em 147-15-55-124.sslip.io. O codigo do backend tem default hardcoded 'https://hicleo.com.br' em env.ts:88-89 e no trial cron."
estado: corrigido
legacy: true
---

## História

Como operadora, quero **`hicleo.com.br` resolvendo e com HTTPS válido**, servindo o site no apex e a
API sob `/api` na mesma origem, para o cliente comprar e ativar sem erro de certificado nem de CORS.

## Regras de negócio

- **API no apex (`hicleo.com.br/api/*`).** Decisão de produto: centraliza o acesso. Efeito técnico
  importante — mesma origem significa **zero CORS** para o navegador.
- **O Caddy é o único terminador TLS.** Já roda em 80/443 com Let's Encrypt; nada de nginx paralelo.
- **O bloco do Affiliate não pode ser alterado.** `147-15-55-124.sslip.io` continua exatamente igual.
- **O Affiliate fica em DNS Only no Cloudflare (nuvem cinza).** Proxy laranja na frente quebra o
  `/webhooks/instagram` (IP real) e o download de mídia da Meta (erro 9004).
- **O Hi Cleo pode e deve ficar com proxy ligado.** O webhook do Mercado Pago valida HMAC (não IP),
  então passar pelo Cloudflare é seguro e traz cache + DDoS grátis.
- **`www` redireciona 301 para o apex**, preservando caminho e query.
- **Webhook da Evolution continua interno.** `validateInternalOrigin` (`security.ts:63-77`) rejeita
  origem externa com 403 — esse path **não** aparece no Caddy público.
- **Antes do DNS propagar, existe fallback.** `hicleo.147-15-55-124.sslip.io` permite validar tudo
  hoje, sem esperar propagação.

## Critérios de aceite

- **CA-1** — O DNS shall ter `A @ → 147.15.55.124` e `A www → 147.15.55.124` no Cloudflare com
  proxy **ligado**, e `dig +short hicleo.com.br` shall responder o IP da Cloudflare (não o da VPS).
  prova: `manual:dig +short hicleo.com.br && dig +short www.hicleo.com.br`
- **CA-2** — O `147-15-55-124.sslip.io` shall permanecer em **DNS Only**; `dig +short` shall devolver
  exatamente `147.15.55.124`.
  prova: `manual:dig +short 147-15-55-124.sslip.io`
- **CA-3** — O `Caddyfile` shall servir `hicleo.com.br` com `handle /api/*` e `/webhooks/*` para
  `127.0.0.1:3101` e o restante para `127.0.0.1:3100`, preservando SSE (sem buffering) no path da API.
  prova: `manual:caddy validate --config /etc/caddy/Caddyfile`
- **CA-4** — `www.hicleo.com.br` shall responder **301** para `https://hicleo.com.br{uri}`.
  prova: `manual:curl -sI https://www.hicleo.com.br | head -1`
- **CA-5** — O certificado shall ser emitido por Let's Encrypt e válido para `hicleo.com.br`, sem
  intervenção manual (Caddy automático).
  prova: `manual:curl -sI https://hicleo.com.br | grep -i strict-transport && openssl s_client -connect hicleo.com.br:443 </dev/null 2>/dev/null | grep 'subject='`
- **CA-6** — `http://hicleo.com.br` shall redirecionar para `https://`.
  prova: `manual:curl -sI http://hicleo.com.br | head -1`
- **CA-7** — O fallback `https://hicleo.147-15-55-124.sslip.io` shall servir a aplicação **antes** da
  propagação do DNS, permitindo validar o deploy.
  prova: `manual:curl -sf https://hicleo.147-15-55-124.sslip.io/api/activation/plans`
- **CA-8** — O bloco `147-15-55-124.sslip.io` do `Caddyfile` shall ser byte-a-byte idêntico ao atual
  (o `/go` e a mídia do Affiliate continuam servidos).
  prova: `manual:curl -sI https://147-15-55-124.sslip.io/health | head -1`
- **CA-9** — O `Caddyfile` shall **não** conter `file_server` nem `root` em nenhum bloco; paths como
  `/.env`, `/.git/HEAD` e `/.ssh/id_rsa` shall **nunca** retornar 200, porque scanners varrem o host
  assim que o certificado entra no CT log (observado em 02/12: 8 IPs em <5 min).
  prova: `manual:grep -cE 'file_server|root ' /etc/caddy/Caddyfile` (0) e `curl -sk -o /dev/null -w '%{http_code}' https://hicleo.com.br/.env` (nunca 200)

## Não-objetivos

- Não muda o `ssl` mode do Cloudflare para "Flexible" (deve ser **Full (strict)**).
- Não cria subdomínio `api.` — a API é servida no apex.
- Não mexe em registros DNS de outros serviços.
- Não configura e-mail, MX ou SPF.
- Não instala certbot: o Caddy gerencia o ciclo do certificado.
