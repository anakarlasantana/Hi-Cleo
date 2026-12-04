# Desenho -- FIX-019

## O modelo correto

```
CONTA (users.owner_user_id ?? users.id)   <- a entidade que paga o plano
  |- regras de negocio (businesses)        <- COMPARTILHADO
  |- catalogo de materiais                 <- COMPARTILHADO
  |- regras (rules)                        <- COMPARTILHADO
  '- slots do plano (plan_limits.max_users)
       |
       |- sessao 1 -> leads, messages, follow_ups   <- INDIVIDUAL
       |- sessao 2 -> leads, messages, follow_ups   <- INDIVIDUAL
       '- sessao 3 -> leads, messages, follow_ups   <- INDIVIDUAL
```

O dono **nao** e uma sessao em Equipe/Empresa. Em Solo ele e a entidade e a unica sessao,
entao `owner_user_id` e nulo e `owner_user_id ?? id` resolve para ele mesmo.

## Por que isso importa (o defeito, medido)

```ts
// message.processor.ts:850 -- HOJE
const business = await userRepo.getBusiness(user.id);
```

`user` e o dono da **sessao** (o atendente). E o atendente tem business proprio, criado no
`acceptInvite`:

```ts
// invites.service.ts:126
plan: 'solo',
owner_user_id: invite.owner_user_id,
await this.userRepo.createBusiness(collaborator.id, {
  name: collaboratorData.businessType || collaboratorData.name,  // sem businessType = NOME DA PESSOA
  services: collaboratorData.businessType,                       // undefined
});
```

O onboarding do colaborador e de **2 etapas** (`regras-de-negocio.md:202`: nome + horario).
Ele nunca informa servico nem preco. **Resultado:** o cliente que fala com o numero da
atendente recebe resposta generica -- a Cleo nao enxerga o salao. O proprio codigo ja
documentava o sintoma: *"sem tipo de negocio e tom de voz o colaborador recebia respostas
genericas"*.

## As tres faces da mesma raiz

| # | Ativo | Codigo | Hoje resolve por | Deveria |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Perfil do negocio | `processor:850` | `user.id` | conta |
| 2 | Catalogo de materiais | `processor:394,1266` | `user.id` (lead `materials`) | conta |
| 3 | Slots / expiracao | `plans.repository:64`, `cancellation.repository:103` | `user.id` do dono | sessoes da conta |
| -- | Leads / mensagens | queries dos repositorios | `user.id` | **permanece** (decisao A) |

## A correcao

### 1. Resolver canonico

```ts
// backend/src/shared/utils/conta.ts (novo)
/**
 * O identificador da CONTA a que um usuario pertence.
 *
 * Colaborador: `owner_user_id` (herda acesso, nao paga).
 * Dono Solo: ele mesmo.
 */
export function contaDe(user: { id: string; owner_user_id?: string | null }): string {
  return user.owner_user_id ?? user.id;
}
```

Funcao pura, testavel, **unico caminho** para resolver ativo do negocio. O
`propriedade.test.ts` do TEST-002 proibe chamadas diretas com `user.id`.

### 2. Perfil e materiais

```ts
const contaId = contaDe(user);
const business = await userRepo.getBusiness(contaId);
// ...
const materialLead = await leadService.findOrCreate(contaId, 'materials', 'Materiais');
```

### 3. `acceptInvite` para de criar business

O colaborador nao tem negocio proprio -- o negocio e da conta. Remover o bloco
`createBusiness`. Os campos de horario do formulario passam a nao alimentar a resposta
(registrado como follow-up: simplificar o onboarding do colaborador).

### 4. Slots e expiracao por conta

```sql
-- sessoes da conta
where user_id = :conta
   or user_id in (select id from users where owner_user_id = :conta)
```

Aplicado em `countActiveUsers`, `disconnectExcessUsers` e `disconnectAllSessions`.

## Alternativas descartadas

- **Copiar o business do dono para o colaborador no `acceptInvite`.** Vira *snapshot*: quando
o dono muda preco ou horario, os atendentes ficam com o dado velho e a equipe responde
diferente -- exatamente o problema que este fix elimina.
- **Manter o business do colaborador e preencher no onboarding dele.** Contradiz o modelo
(negocio unico) e obriga o atendente a recadastrar o negocio
- **Agregar leads por conta.** Fora de escopo por decisao explicita (cada sessao ve as suas).

## Risco e mitigacao

O fix muda o que a Cleo responde no numero de um colaborador. Em producao hoje existe **uma**
conta (Solo, sem colaborador), entao o comportamento atual nao muda: `owner_user_id` e nulo e
`contaDe(user)` devolve o proprio id. O risco aparece so quando o primeiro colaborador for
convidado -- e e justamente para esse momento que o fix existe.
