import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do BUG-009 (04/12/2026): o repository devolvia a linha crua do
 * Drizzle (`as unknown as ActivationCode`), então `user_id` chegava undefined
 * e o QR Code NUNCA era gerado:
 *
 *   GET /api/activation/slots/:code   -> 404 'Código inválido'
 *   GET /api/activation/qrcode/:code  -> 403 'Código sem vínculo de proprietário'
 *
 * O `.harness/instructions.md` proíbe `as unknown as Type` exatamente por isso:
 * Drizzle devolve camelCase e a interface do port espera snake_case.
 */

const selectResult = vi.fn();

vi.mock('../../shared/config/database.js', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: vi.fn().mockImplementation(async () => selectResult()),
          orderBy: () => ({ limit: vi.fn().mockImplementation(async () => selectResult()) }),
        }),
      }),
    }),
  },
}));

import { DrizzleActivationRepository } from './activation.repository.js';

/** Linha como o Drizzle devolve (camelCase). */
const rowDrizzle = {
  id: 'ac-1',
  code: 'ATIVAR-NW7G',
  plan: 'solo',
  paymentId: 'ORD-1',
  userId: 'user-abc',
  userEmail: 'ana@exemplo.com',
  used: true,
  usedBy: 'user-abc',
  activatedAt: new Date('2026-12-04T12:25:59Z'),
  expiresAt: new Date('2026-12-31T00:00:00Z'),
  createdAt: new Date('2026-12-04T12:20:00Z'),
};

describe('DrizzleActivationRepository — mapeamento camelCase → snake_case', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectResult.mockResolvedValue([rowDrizzle]);
  });

  it('findCodeByValue devolve user_id (não undefined)', async () => {
    const repo = new DrizzleActivationRepository();
    const code = await repo.findCodeByValue('ATIVAR-NW7G');

    expect(code).not.toBeNull();
    expect(code!.user_id).toBe('user-abc');
  });

  it('mapeia todos os campos snake_case que o controller consome', async () => {
    const repo = new DrizzleActivationRepository();
    const code = await repo.findCodeByValue('ATIVAR-NW7G');

    expect(code).toMatchObject({
      id: 'ac-1',
      code: 'ATIVAR-NW7G',
      plan: 'solo',
      payment_id: 'ORD-1',
      user_id: 'user-abc',
      user_email: 'ana@exemplo.com',
      used: true,
      used_by: 'user-abc',
    });
    expect(typeof code!.expires_at).toBe('string');
    expect(typeof code!.created_at).toBe('string');
    expect(code!.activated_at).toBe('2026-12-04T12:25:59.000Z');
  });

  it('findValidCode também devolve user_id', async () => {
    const repo = new DrizzleActivationRepository();
    const code = await repo.findValidCode('ATIVAR-NW7G');

    expect(code!.user_id).toBe('user-abc');
  });

  it('findByUserId também devolve user_id', async () => {
    const repo = new DrizzleActivationRepository();
    const code = await repo.findByUserId('user-abc');

    expect(code!.user_id).toBe('user-abc');
  });

  it('código sem userId no banco vira null explícito (não undefined)', async () => {
    selectResult.mockResolvedValue([{ ...rowDrizzle, userId: null, usedBy: null, userEmail: null, activatedAt: null }]);
    const repo = new DrizzleActivationRepository();
    const code = await repo.findCodeByValue('ATIVAR-NW7G');

    expect(code!.user_id).toBeNull();
    expect(code!.activated_at).toBeNull();
  });
});
