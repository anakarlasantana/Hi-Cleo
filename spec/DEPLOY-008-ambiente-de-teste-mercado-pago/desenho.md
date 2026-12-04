# Desenho — DEPLOY-008

## O que aconteceu em 02/12 (a evidência que originou esta spec)

```
Checkout com cartão 5031 4332 1540 6351, credencial de PRODUÇÃO:

[MercadoPago] createOrder error:
{"errors":[{"code":"unprocessable_content","message":"Unprocessable Entity"}]}

Reproduzido na API de Payments:
HTTP 400 { "message": "bin_not_found",
           "cause": [{"code": 10105, "description": "Bin not found"}] }
```

`bin_not_found` não significa "cartão inválido" nem "integração quebrada": significa que **aquele
BIN não existe na conta que está cobrando**. Cartão de teste só existe no sandbox.

## Por que isso custa caro

| Pista | Leitura errada | Leitura certa |
| :--- | :--- | :--- |
| `422 unprocessable_content` (Orders) / `400 bin_not_found` (Payments) | "a integração está quebrada" | "o cartão é de teste, a credencial é de produção" |
| Token foi gerado com sucesso | "então a Public Key está errada" | o SDK só tokeniza; a validação de BIN é do **emissor**, no backend |
| PIX funciona | "então a credencial está errada" | PIX de produção é válido; **só cartão de teste** depende do sandbox |

## Os dois mundos do Mercado Pago

```
PRODUÇÃO                              SANDBOX
├─ credencial APP_USR- (conta real)   ├─ credencial APP_USR-/TEST- (aplicação de teste)
├─ PIX real funciona ✅                ├─ PIX de teste funciona ✅
├─ cartão REAL funciona ✅             ├─ cartão de TESTE funciona ✅
└─ cartão de TESTE → bin_not_found ❌  └─ cartão REAL → recusado ❌
```

**Consequência de projeto:** testar cartão **exige** sandbox. Não há como contornar.

## Fluxo do script

```
scripts/trocar-mp.sh sandbox
  ├─ checa NODE_ENV=production → exige --force (CA-6)
  ├─ guarda .env atual em .env.creds.<ambiente>.<carimbo>   (CA-1)
  ├─ copia as 3 variáveis de .env.mp.sandbox                (CA-2)
  ├─ grava marcador `# MP_AMBIENTE=sandbox`
  └─ avisa: rebuild do frontend é obrigatório (Public Key é build-time)

scripts/trocar-mp.sh status
  └─ mostra o ambiente ativo + alerta quando é sandbox       (CA-3)

scripts/trocar-mp.sh production
  └─ o caminho de volta — restaura as credenciais reais
```

## Contrato

| Arquivo | Conteúdo | Versionado? |
| :--- | :--- | :--- |
| `.env` | ambiente **ativo** | ❌ gitignored |
| `.env.mp.sandbox` | as 3 variáveis de teste | ❌ gitignored |
| `.env.mp.production` | as 3 variáveis de produção | ❌ gitignored |
| `.env.creds.<amb>.<carimbo>` | backup automático | ❌ gitignored |

> ⚠️ Nenhum desses entra no git. A **documentação** das contas (e-mails, user IDs) vive em
> `docs/tecnico/credenciais-teste-mercadopago.md`; as **senhas** ficam só no `.env.mp.sandbox` local.

## Por que `APP_USR-` nos dois lados

O MP usa o mesmo prefixo `APP_USR-` para token de produção e de sandbox (aplicação de teste). **Não é
possível distinguir pelo formato.** Por isso o script grava um marcador explícito:

```env
# MP_AMBIENTE=sandbox
```

Sem o marcador, `detectar()` assume `PRODUCAO` — o padrão seguro.

## Decisões e por quês

- **Trocar as 3 juntas (CA-2):** token de teste + public key de produção gera erro ainda mais confuso
  (tokeniza no sandbox, cobra na conta real, ou o inverso).
- **`--force` para sandbox com `NODE_ENV=production` (CA-6):** o pior cenário é vender achando que está
  em produção e nenhum pagamento processar. Falhar alto é melhor.
- **Marcador em vez de heurística:** tentar adivinhar o ambiente pelo prefixo da chave seria frágil.
- **Backup antes de sobrescrever (CA-1):** permite voltar exatamente ao estado anterior, sem depender de
  lembrar os valores.
- **Não separar banco por ambiente:** o objetivo é testar a **integração de pagamento**, não isolar
  dados. Isolar exigiria um segundo Postgres e dobraria a complexidade sem provar mais nada.
- **PIX fora do escopo:** já validado em produção em 02/12 (order criada, `activation_code` gerado).

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Esquecer em sandbox e tentar vender | `status` avisa em amarelo; CA-3 |
| Rebuild esquecido após trocar | o script imprime o comando; CA-2 |
| Perder as credenciais de produção | backup automático `.env.creds.*`; CA-1 |
| `.env.mp.*` commitado por engano | `.gitignore` cobre `.env*` (conferir no T-1) |
| Cartão de teste "funcionar" em produção por acidente | impossível: `bin_not_found` |
