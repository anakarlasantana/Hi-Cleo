import { describe, it, expect } from 'vitest';
import { contaDe } from './conta.js';

/**
 * FIX-019 — o identificador da CONTA.
 *
 * O produto vende plano por número e o dono é a ENTIDADE do negócio, não uma
 * sessão. Ativos do negócio (perfil, catálogo, regras, slots) existem uma vez por
 * conta; conversas (leads, mensagens) existem por sessão.
 *
 * Este é o único caminho para resolver a conta — `propriedade.test.ts` reprova
 * chamadas diretas com `user.id`.
 */
describe('contaDe — dono Solo e colaborador', () => {
  it('dono Solo: a conta é ele mesmo (owner_user_id nulo)', () => {
    expect(contaDe({ id: 'user-1', owner_user_id: null })).toBe('user-1');
  });

  it('dono Solo: campo ausente também resolve para ele', () => {
    expect(contaDe({ id: 'user-1' })).toBe('user-1');
  });

  it('colaborador: a conta é o dono', () => {
    expect(contaDe({ id: 'colab-9', owner_user_id: 'dono-1' })).toBe('dono-1');
  });

  it('colaborador de colaborador continua resolvendo o dono (sem corrente)', () => {
    // O schema não permite colaborador de colaborador, mas a função não deve
    // inventar profundidade: um nível só, por `owner_user_id`.
    expect(contaDe({ id: 'x', owner_user_id: 'dono-1' })).toBe('dono-1');
  });
});
