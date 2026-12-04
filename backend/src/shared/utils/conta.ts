/**
 * Identificador da CONTA a que um usuário pertence.
 *
 * POR QUE existe (FIX-019): o produto vende plano por NÚMERO — Solo 1, Equipe 3,
 * Empresa 8 — e o **dono é a entidade do negócio**, não uma sessão. Os números
 * conectados são dos atendentes, e todos respondem com as MESMAS regras do
 * negócio:
 *
 *   CONTA (owner_user_id ?? id)
 *     ├── perfil do negócio, catálogo de materiais, regras, slots   ← compartilhado
 *     └── sessões → leads, mensagens, follow-ups                    ← por número
 *
 * Antes desta função o código resolvia tudo por `user.id` (a SESSÃO). Consequência
 * medida: o colaborador respondia com um perfil de negócio próprio e vazio (o
 * onboarding dele tem 2 etapas, nome e horário), então o cliente recebia resposta
 * genérica mesmo com o serviço e o preço configurados pelo dono.
 *
 * Dono Solo: `owner_user_id` é nulo e a conta é ele mesmo — por isso `?? id` e não
 * um `if` separado.
 *
 * Toda resolução de **ativo do negócio** deve passar por aqui; o
 * `propriedade.test.ts` reprova chamadas diretas com `user.id`.
 */
export function contaDe(user: { id: string; owner_user_id?: string | null }): string {
  return user.owner_user_id ?? user.id;
}
