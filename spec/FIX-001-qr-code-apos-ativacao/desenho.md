# Desenho — FIX-001

## O bug, medido em produção (04/12/2026)

```
GET /api/activation/slots/ATIVAR-9S5G    -> 404 {"error":"Código inválido"}
GET /api/activation/slots/ATIVAR-NW7G    -> 404 {"error":"Código inválido"}
GET /api/activation/qrcode/ATIVAR-9S5G   -> 403 {"error":"Código sem vínculo de proprietário"}
GET /api/activation/qrcode/ATIVAR-NW7G   -> 400 {"error":"Este código de ativação já foi utilizado..."}
```

Banco, no mesmo instante:

```
    code     | len | used | tem_user
-------------+-----+------+----------
 ATIVAR-9S5G |  11 | f    | t          <- existe, não usado, TEM user
 ATIVAR-NW7G |  11 | t    | t          <- existe, usado,      TEM user
```

E, dentro do container, chamando o repository direto:

```
$ container.activationRepo.findCodeByValue('ATIVAR-9S5G')
achou: ATIVAR-9S5G used=false user=nao      <- user_id undefined!
```

**O código existe no banco, mas o objeto devolvido perde o `user_id`.**

## Causa raiz: cast proibido no repository

```ts
// activation.repository.ts (antes)
const [data] = await db.select().from(activationCodes).where(...).limit(1);
return data as unknown as ActivationCode;      // ← linha 36, 49, 60, 71
```

O Drizzle devolve **camelCase** (`userId`, `paymentId`, `usedBy`, `activatedAt`,
`expiresAt`, `createdAt`). A interface do port usa **snake_case**
(`user_id`, `payment_id`, `used_by`, `activated_at`, `expires_at`, `created_at`).

Com o cast, o TypeScript para de reclamar e o runtime entrega `undefined` em todos
os campos compostos. O controller então cai em `if (!activationCode.user_id)`:

- `/slots` → `404 Código inválido`
- `/qrcode` → `403 Código sem vínculo de proprietário`

**O projeto já resolveu exatamente esse bug para `User`:**

```ts
/**
 * Converte a linha do Drizzle (camelCase) para o tipo `User` (snake_case).
 * Sem isso, `user.subscription_status` e `user.trial_responses_used` vinham
 * undefined: o guard do TRIAL nunca rodava...
 */
private toUser(row: typeof users.$inferSelect): User { ... }
```

O mesmo raciocínio nunca foi aplicado a `ActivationCode` — e o
`.harness/instructions.md` é explícito: *"NUNCA use `as unknown as Type`"*.

## Segundo bloqueio: `used` rejeitado no momento errado

Mesmo com o mapeamento corrigido, `ATIVAR-NW7G` cairia em:

```ts
if (activationCode.used) {
  res.status(400).json({ error: 'Este código de ativação já foi utilizado.' });
}
```

Mas o fluxo documentado (`docs/produto/regras-de-negocio.md` §2.4) é:

```
2.3 Ativação → Onboarding (WhatsApp)   -> aqui o código é marcado used
2.4 Onboarding → Conexão (QR Code)     -> a tela abre DEPOIS
```

**No caminho normal o código sempre está `used` nesta tela.** A rejeição
transformava o passo 2.4 em impossível. Removida.

O que **realmente** protege continua no lugar:

| Guarda | Motivo |
| :--- | :--- |
| `user_id` presente | sem dono, o QR criaria instância órfã |
| `subscription_status === 'active'` | quem cancelou não conecta |
| `planService.canAddUser` | respeita o limite do plano |
| `activationCode` existe | código inventado não passa |

## Terceiro problema: `slotsError` matava o QR no frontend

```ts
// conectar-content.tsx (antes)
useQRConnection(hasAcceptedTerms && !slotsError ? activationCode : null)
                                              ↑
              slotsError = true  ->  code = null  ->  useQRConnection retorna
              sem buscar           ->  status fica "loading" PARA SEMPRE
```

O contador de vagas é informativo; falhar nele não deveria impedir o QR. Agora
o `code` só depende de `hasAcceptedTerms`.

## Mudanças

| # | Arquivo | Mudança |
| :-- | :--- | :--- |
| 1 | `activation.repository.ts` | `toActivationCode()` + 4 casts substituídos por chamadas a ele |
| 2 | `activation.controller.ts` | removido o `if (activationCode.used) return 400` do `/qrcode` |
| 3 | `frontend/app/conectar/conectar-content.tsx` | `useQRConnection` não recebe mais `null` por causa de `slotsError` |
| 4 | `activation.repository.test.ts` (novo) | 5 testes do mapeamento |
| 5 | `activation.controller.test.ts` | teste do `used` invertido: antes exigia 400, agora exige QR gerado |

## Decisões e por quês

- **Mapear explicitamente em vez de `select({...})` com aliases:** o `toUser` já
  estabeleceu o padrão (`toXxx()` privado) e o `.harness` documenta. Um `select`
  com alias resolveria só este método e deixaria os outros três com o mesmo bug.
- **Não bloquear por `used`:** o código é a identidade do usuário no fluxo de
  conexão, não um cupom de uso único. O que expira é a **assinatura**, não o
  direito de conectar.
- **`created_at` com fallback para `expiresAt`:** a coluna tem `defaultNow()`,
  mas linhas antigas podem ter `null`; o contrato declara `string`, então o
  mapper precisa garantir o tipo.
- **Manter 403 para assinatura inativa:** é a diferença entre "não sei quem é"
  (404), "sei mas não pode" (403) e "pode, aqui está o QR" (200).

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Código usado de user inativo passar a gerar QR | `subscription_status` é checado antes do QR (CA-4) |
| Instância órfã por gerar QR de código sem dono | `user_id` continua obrigatório (403) |
| Outros repositories com o mesmo cast | `grep 'as unknown as'` mostra `Business` na linha 210 — registrado como dívida, fora do escopo desta correção |
| Frontend antigo em cache | rebuild do frontend + orientação de hard reload |

## Dívida registrada (não corrigida aqui)

`activation.repository.ts:210` ainda faz `(data as unknown as Business) || null`.
`Business` tem campos compostos (`business_name`, `tone_of_voice`...), então o
mesmo sintoma pode aparecer em qualquer leitura de negócio. Corrigir exige
conhecer quais campos o consumidor usa — vale um item próprio.
