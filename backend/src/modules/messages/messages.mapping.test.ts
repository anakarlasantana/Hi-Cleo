import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do FIX-007 (05/12/2026): `messages.repository.ts` devolvia a linha
 * crua do Drizzle com `as unknown as Message`. Drizzle devolve camelCase
 * (`leadId`, `mediaType`, `mediaMimeType`, `mediaFileName`, `mediaKey`) e o port
 * espera snake_case — então TODOS os campos de mídia chegavam `undefined`.
 *
 * `media_type` é o que o material flow usa para separar foto/PDF/áudio: sem ele
 * a Cleo não encontra o material que o dono mandou.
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
        orderBy: () => ({ limit: vi.fn().mockImplementation(async () => selectResult()) }),
      }),
    }),
    insert: () => ({ values: () => ({ returning: async () => selectResult() }) }),
  },
}));

import { DrizzleMessageRepository } from './messages.repository.js';

const rowDrizzle = {
  id: 'msg-1',
  leadId: 'lead-1',
  text: 'segue o catálogo',
  direction: 'outbound',
  mediaType: 'document',
  mediaMimeType: 'application/pdf',
  mediaFileName: 'catalogo.pdf',
  mediaKey: 'k-1',
  timestamp: new Date('2026-12-05T10:00:00Z'),
};

describe('DrizzleMessageRepository — mapeamento camelCase → snake_case', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectResult.mockResolvedValue([rowDrizzle]);
  });

  it('getLastMessage devolve os campos de mídia (não undefined)', async () => {
    const repo = new DrizzleMessageRepository();
    const msg = await repo.getLastMessage('lead-1');

    expect(msg).not.toBeNull();
    expect(msg!.media_type).toBe('document');
    expect(msg!.media_mime_type).toBe('application/pdf');
    expect(msg!.media_file_name).toBe('catalogo.pdf');
    expect(msg!.media_key).toBe('k-1');
  });

  it('mapeia lead_id e timestamp como string ISO', async () => {
    const repo = new DrizzleMessageRepository();
    const msg = await repo.getLastMessage('lead-1');

    expect(msg!.lead_id).toBe('lead-1');
    expect(msg!.timestamp).toBe('2026-12-05T10:00:00.000Z');
  });

  it('mensagem sem mídia vira null explícito (não undefined)', async () => {
    selectResult.mockResolvedValue([
      { ...rowDrizzle, mediaType: null, mediaMimeType: null, mediaFileName: null, mediaKey: null },
    ]);
    const repo = new DrizzleMessageRepository();
    const msg = await repo.getLastMessage('lead-1');

    expect(msg!.media_type).toBeNull();
    expect(msg!.media_key).toBeNull();
  });

  it('devolve null quando não há mensagem', async () => {
    selectResult.mockResolvedValue([]);
    const repo = new DrizzleMessageRepository();

    expect(await repo.getLastMessage('lead-1')).toBeNull();
  });
});
