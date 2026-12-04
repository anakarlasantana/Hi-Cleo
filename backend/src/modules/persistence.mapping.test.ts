import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do FIX-007 (05/12/2026).
 *
 * O projeto proíbe `as unknown as Type` nos repositories. Drizzle devolve
 * **camelCase** (`userId`, `createdAt`); os ports usam **snake_case**
 * (`user_id`, `created_at`). O cast convence o compilador e entrega `undefined`
 * em runtime — sem erro, sem log, com o sintoma longe da causa.
 *
 * Histórico real nesta base: FIX-001 (QR nunca gerado), FIX-005 (follow-up mudo),
 * FIX-008 (Business colapsado) — todos a mesma classe.
 *
 * Aqui cada repository é exercitado com uma linha **camelCase** e conferimos o
 * objeto snake_case de saída, campo por campo.
 */

let resultado: any = [];

/**
 * Cadeia do Drizzle simulada: todo método devolve a si mesma e o objeto é
 * "thenable", então `await` funciona em qualquer combinação de
 * `.where().orderBy().limit()` e também em `.returning()`.
 */
function cadeia(): any {
  const p: any = {
    from: () => p,
    where: () => p,
    orderBy: () => p,
    limit: () => p,
    values: () => p,
    set: () => p,
    returning: () => p,
    then: (resolve: any) => Promise.resolve(resultado).then(resolve),
  };
  return p;
}

vi.mock('../shared/config/database.js', () => ({
  db: {
    select: () => cadeia(),
    insert: () => cadeia(),
    update: () => cadeia(),
    delete: () => cadeia(),
    transaction: async (fn: any) => fn({ select: () => cadeia(), delete: () => cadeia() }),
  },
}));

import { DrizzleRuleRepository } from './rules/rules.repository.js';
import { DrizzleOnboardingRepository } from './onboarding/onboarding.repository.js';
import { DrizzleCancellationRepository } from './cancellation/cancellation.repository.js';
import { DrizzleInviteRepository } from './invites/invites.repository.js';
import { isMensagemEvolution } from './webhooks/webhooks.controller.js';

const AGORA = new Date('2026-12-05T12:00:00.000Z');

describe('FIX-007 — RulesRepository mapeia camelCase → snake_case', () => {
  beforeEach(() => { resultado = []; });

  it('listActive entrega user_id (não undefined)', async () => {
    resultado = [{ id: 'r1', userId: 'u1', condition: 'preço', response: 'R$ 100', active: true }];

    const [regra] = await new DrizzleRuleRepository().listActive('u1');

    expect(regra).toEqual({ id: 'r1', user_id: 'u1', condition: 'preço', response: 'R$ 100', active: true });
    expect(regra.user_id).toBe('u1');
  });

  it('create entrega o mesmo mapa', async () => {
    resultado = [{ id: 'r2', userId: 'u1', condition: 'prazo', response: '3 dias', active: true }];

    const regra = await new DrizzleRuleRepository().create('u1', 'prazo', '3 dias');

    expect(regra.user_id).toBe('u1');
    expect(regra.active).toBe(true);
  });

  it('tolera active nulo (default do schema)', async () => {
    resultado = [{ id: 'r3', userId: 'u1', condition: 'c', response: 'r', active: null }];

    const [regra] = await new DrizzleRuleRepository().listActive('u1');

    expect(regra.active).toBe(true);
  });
});

describe('FIX-007 — OnboardingRepository mapeia camelCase → snake_case', () => {
  beforeEach(() => { resultado = []; });

  it('getState entrega user_id e updated_at ISO', async () => {
    resultado = [{ id: 'o1', userId: 'u1', step: 'confirm_name', data: { nome: 'Ana' }, updatedAt: AGORA }];

    const estado = await new DrizzleOnboardingRepository().getState('u1');

    expect(estado).toEqual({
      id: 'o1',
      user_id: 'u1',
      step: 'confirm_name',
      data: { nome: 'Ana' },
      updated_at: AGORA.toISOString(),
    });
  });

  it('degrada passo desconhecido em vez de deixar valor inválido circular', async () => {
    resultado = [{ id: 'o1', userId: 'u1', step: 'passo_que_nao_existe', data: {}, updatedAt: AGORA }];

    const estado = await new DrizzleOnboardingRepository().getState('u1');

    expect(estado?.step).toBe('awaiting_intro_confirmation');
  });

  it('normaliza data jsonb para Record<string, string>', async () => {
    resultado = [{ id: 'o1', userId: 'u1', step: 'confirm_name', data: { a: 1, b: null }, updatedAt: AGORA }];

    const estado = await new DrizzleOnboardingRepository().getState('u1');

    expect(estado?.data).toEqual({ a: '1', b: '' });
  });

  it('devolve null quando não há linha', async () => {
    resultado = [];

    expect(await new DrizzleOnboardingRepository().getState('u1')).toBeNull();
  });

describe('FIX-007 — CancellationRepository mapeia camelCase → snake_case', () => {
  beforeEach(() => { resultado = []; });

  it('getCancellation entrega user_id e datas ISO', async () => {
    resultado = [{
      id: 'c1', userId: 'u1', cancelledAt: AGORA, accessUntil: AGORA,
      reason: 'nao uso', refundEligible: true, refundProcessed: false, reactivatedAt: null,
    }];

    const c = await new DrizzleCancellationRepository().getCancellation('u1');

    expect(c).toEqual({
      id: 'c1',
      user_id: 'u1',
      cancelled_at: AGORA.toISOString(),
      access_until: AGORA.toISOString(),
      refund_eligible: true,
      refund_processed: false,
      reactivated_at: null,
    });
  });

  it('getUserSubscription entrega subscription_started_at ISO', async () => {
    resultado = [{ id: 'u1', subscription_status: 'cancelled', subscription_started_at: AGORA }];

    const s = await new DrizzleCancellationRepository().getUserSubscription('u1');

    expect(s).toEqual({
      id: 'u1',
      subscription_status: 'cancelled',
      subscription_started_at: AGORA.toISOString(),
    });
  });

  it('findExpiredSubscriptions devolve Cancellation completo (sem cast)', async () => {
    const repo = new DrizzleCancellationRepository();
    vi.spyOn(repo, 'getUserSubscription').mockResolvedValue({
      id: 'u1',
      subscription_status: 'cancelled',
      subscription_started_at: null,
    });

    resultado = [{
      id: 'c1', userId: 'u1', cancelledAt: AGORA, accessUntil: AGORA,
      reason: null, refundEligible: false, refundProcessed: false, reactivatedAt: null,
    }];

    const lista = await repo.findExpiredSubscriptions();

    expect(lista).toHaveLength(1);
    expect(lista[0].user_id).toBe('u1');
    expect(lista[0].access_until).toBe(AGORA.toISOString());
  });
});

describe('FIX-007 — InviteRepository mapeia camelCase → snake_case', () => {
  beforeEach(() => { resultado = []; });

  it('findByToken entrega owner_user_id e used_by_user_id', async () => {
    resultado = [{
      id: 'i1', ownerUserId: 'dono', phone: '5585999999999', token: 'tok',
      status: 'pending', createdAt: AGORA, expiresAt: AGORA, usedByUserId: null,
    }];

    const convite = await new DrizzleInviteRepository().findByToken('tok');

    expect(convite).toEqual({
      id: 'i1',
      owner_user_id: 'dono',
      phone: '5585999999999',
      token: 'tok',
      status: 'pending',
      created_at: AGORA.toISOString(),
      expires_at: AGORA.toISOString(),
      used_by_user_id: null,
    });
  });

  it('listByOwner mapeia a lista inteira', async () => {
    resultado = [{
      id: 'i1', ownerUserId: 'dono', phone: '5585999999999', token: 'tok',
      status: 'accepted', createdAt: AGORA, expiresAt: AGORA, usedByUserId: 'colab',
    }];

    const [convite] = await new DrizzleInviteRepository().listByOwner('dono');

    expect(convite.owner_user_id).toBe('dono');
    expect(convite.used_by_user_id).toBe('colab');
  });

  it('degrada status desconhecido para pending (não deixa circular)', async () => {
    resultado = [{
      id: 'i1', ownerUserId: 'dono', phone: '5585999999999', token: 'tok',
      status: 'status_invalido', createdAt: AGORA, expiresAt: AGORA, usedByUserId: null,
    }];

    const convite = await new DrizzleInviteRepository().findByToken('tok');

    expect(convite?.status).toBe('pending');
  });
});

describe('FIX-007 — guarda de forma do payload legado da Evolution', () => {
  it('aceita mensagem com key completa', () => {
    expect(isMensagemEvolution({ key: { remoteJid: '5511@s.whatsapp.net', fromMe: false, id: 'X1' } })).toBe(true);
  });

  it.each([
    ['sem key', {}],
    ['key não-objeto', { key: 'x' }],
    ['sem remoteJid', { key: { fromMe: false, id: 'X1' } }],
    ['remoteJid vazio', { key: { remoteJid: '', fromMe: false, id: 'X1' } }],
    ['fromMe ausente', { key: { remoteJid: 'a@b', id: 'X1' } }],
    ['fromMe como string', { key: { remoteJid: 'a@b', fromMe: 'false', id: 'X1' } }],
    ['sem id', { key: { remoteJid: 'a@b', fromMe: false } }],
    ['null', null],
  ])('rejeita payload malformado: %s', (_nome, payload) => {
    expect(isMensagemEvolution(payload)).toBe(false);
  });
});

});
