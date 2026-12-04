import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do cast `as unknown as Business` (05/12/2026) — mesma classe de bug
 * do FIX-001, encontrada na revisão daquele fix.
 *
 * Drizzle devolve camelCase (`targetAudience`, `toneOfVoice`,
 * `businessHoursStart`), o port usa snake_case (`target_audience`,
 * `tone_of_voice`, `business_hours_start`). Com o cast, o TypeScript parava de
 * reclamar e os campos chegavam `undefined` — a Cleo monta o contexto da IA com
 * tom de voz, horário e público, então o defeito aparecia só no comportamento.
 */

const selectResult = vi.fn();

vi.mock('../../shared/config/database.js', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: vi.fn().mockImplementation(async () => selectResult()),
        }),
      }),
    }),
  },
}));

import { DrizzleUserRepository } from './activation.repository.js';

const rowDrizzle = {
  id: 'biz-1',
  userId: 'user-1',
  name: 'Salão da Ana',
  type: 'salao',
  services: 'corte, escova',
  description: 'Salão de bairro',
  targetAudience: 'mulheres 25-45',
  toneOfVoice: 'friendly_professional',
  businessHoursStart: '09:00',
  businessHoursEnd: '19:00',
  timezone: 'America/Sao_Paulo',
  businessDays: ['mon', 'tue', 'wed'],
  createdAt: new Date('2026-12-01T10:00:00Z'),
};

describe('DrizzleUserRepository.getBusiness — mapeamento camelCase → snake_case', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectResult.mockResolvedValue([rowDrizzle]);
  });

  it('mapeia os campos que a IA consome (não podem ser undefined)', async () => {
    const repo = new DrizzleUserRepository();
    const biz = await repo.getBusiness('user-1');

    expect(biz).not.toBeNull();
    expect(biz!.target_audience).toBe('mulheres 25-45');
    expect(biz!.tone_of_voice).toBe('friendly_professional');
    expect(biz!.business_hours_start).toBe('09:00');
    expect(biz!.business_hours_end).toBe('19:00');
    expect(biz!.business_days).toEqual(['mon', 'tue', 'wed']);
  });

  it('mapeia identidade e conteúdo', async () => {
    const repo = new DrizzleUserRepository();
    const biz = await repo.getBusiness('user-1');

    expect(biz).toMatchObject({
      id: 'biz-1',
      user_id: 'user-1',
      name: 'Salão da Ana',
      type: 'salao',
      services: 'corte, escova',
      description: 'Salão de bairro',
      timezone: 'America/Sao_Paulo',
    });
    expect(typeof biz!.created_at).toBe('string');
  });

  it('devolve null quando não há negócio', async () => {
    selectResult.mockResolvedValue([]);
    const repo = new DrizzleUserRepository();

    expect(await repo.getBusiness('user-1')).toBeNull();
  });

  it('campos opcionais nulos viram undefined (não quebram o prompt)', async () => {
    selectResult.mockResolvedValue([
      { ...rowDrizzle, name: null, type: null, services: null, description: null,
        targetAudience: null, toneOfVoice: null, businessDays: null },
    ]);
    const repo = new DrizzleUserRepository();
    const biz = await repo.getBusiness('user-1');

    expect(biz!.name).toBeUndefined();
    expect(biz!.target_audience).toBeUndefined();
    expect(biz!.tone_of_voice).toBeUndefined();
    expect(biz!.business_days).toBeUndefined();
  });
});
