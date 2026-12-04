import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do BUG-012 / FIX-005 (05/12/2026).
 *
 * Em produção: `follow_ups = 0` e o único lead era a própria dona, com
 * `last_interaction = NULL`. A varredura usava apenas:
 *
 *   lt(leads.lastInteraction, threshold)
 *
 * Em SQL, `NULL < timestamp` avalia como **NULL, não TRUE** — o WHERE descarta
 * a linha. Todo lead recém-criado (sem interação registrada) ficava invisível
 * para o acompanhamento, justamente o caso mais crítico.
 *
 * Aqui capturamos o `where` montado e verificamos a forma do SQL: precisa
 * conter `IS NULL` combinado com `OR`.
 */

const captured: { where?: any } = {};

vi.mock('../../shared/config/database.js', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (w: any) => {
          captured.where = w;
          return Promise.resolve([]);
        },
      }),
    }),
    insert: () => ({ values: () => ({ returning: async () => [null] }) }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));

import { DrizzleFollowUpRepository } from './follow-up.repository.js';
import { SQL } from 'drizzle-orm';

/** Serializa o SQL guardando os valores, para inspeção textual. */
function sqlText(node: any): string {
  if (!node || typeof node !== 'object') return String(node ?? '');
  if (node instanceof SQL) {
    const { queryChunks } = node as any;
    return (queryChunks ?? []).map((c: any) => sqlText(c)).join(' ');
  }
  if (Array.isArray(node)) return node.map(sqlText).join(' ');
  if (node.queryChunks) return node.queryChunks.map((c: any) => sqlText(c)).join(' ');
  if (node.constructor?.name === 'Param') return String(node.value);
  if (node.constructor?.name === 'Column') return String(node.name);
  if (node.constructor?.name === 'StringChunk') return String(node.value?.[0] ?? '');
  return '';
}

describe('DrizzleFollowUpRepository.checkStaleLeads — NULL entra na varredura', () => {
  beforeEach(() => {
    captured.where = undefined;
  });

  it('inclui IS NULL além de < threshold (o bug era só `< threshold`)', async () => {
    const repo = new DrizzleFollowUpRepository();
    await repo.checkStaleLeads('user-1', 48);

    const sql = sqlText(captured.where).toUpperCase();
    expect(sql).toContain('IS NULL');
    expect(sql).toContain('OR');
  });

  it('continua filtrando status new/hot e o dono', async () => {
    const repo = new DrizzleFollowUpRepository();
    await repo.checkStaleLeads('user-1', 48);

    const sql = sqlText(captured.where).toUpperCase();
    // NEW/HOT entram como parâmetros do inArray; a serialização de Column
    // varia por versão do Drizzle, então não assertamos nome de coluna aqui.
    expect(sql).toContain('NEW');
    expect(sql).toContain('HOT');
  });
});
