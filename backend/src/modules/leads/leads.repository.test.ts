import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do FIX-011 (05/12/2026) — lead com `last_interaction = NULL` era
 * invisível para "sem resposta".
 *
 * A query usava apenas:
 *
 *   lt(leads.lastInteraction, threshold)
 *
 * Em SQL, `NULL < timestamp` avalia como **NULL, não TRUE** — o WHERE descarta a
 * linha. Provado em produção: o lead `558591870847` estava com
 * `last_interaction` NULL e nunca aparecia na lista, então a Cleo respondia
 * "tudo em dia" mesmo havendo conversa pendente.
 *
 * Semântica mantida: "sem resposta" = a conversa esfriou (o cliente não fala há
 * mais de N horas). `last_interaction` só é atualizado em inbound, então ele é o
 * relógio da conversa.
 *
 * Aqui capturamos o `where` montado e verificamos a forma do SQL: precisa conter
 * `IS NULL` combinado com `OR`, e o relógio de reserva precisa ser `created_at`.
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

import { DrizzleLeadRepository } from './leads.repository.js';
import { SQL } from 'drizzle-orm';

/**
 * Serializa o SQL guardando os valores, para inspeção textual.
 *
 * Colunas do Postgres chegam como `PgUUID` / `PgText` / `PgTimestamp` (não como
 * `Column`), então o reconhecimento usa a presença de `name` + `table`. Datas
 * viram epoch ms para permitir comparar o limiar.
 */
function sqlText(node: any): string {
  if (node === null || node === undefined) return '';
  if (node instanceof Date) return String(node.getTime());
  if (typeof node !== 'object') return String(node);

  const chunks = (node as any).queryChunks;
  if (node instanceof SQL || chunks) {
    return (chunks ?? []).map((c: any) => sqlText(c)).join(' ');
  }
  if (Array.isArray(node)) return node.map(sqlText).join(' ');

  const tipo = node.constructor?.name ?? '';
  if (tipo === 'Param') return sqlText(node.value);
  if (node.name && node.table) return String(node.name); // coluna
  if (tipo === 'StringChunk') return String(node.value?.[0] ?? '');
  return '';
}

/** Epochs (ms) citados no SQL — usado para conferir o limiar. */
function epochs(where: string): number[] {
  return [...where.matchAll(/(\d{12,13})/g)].map((m) => Number(m[1]));
}

describe('DrizzleLeadRepository.listNoReply — lead sem interação entra na lista', () => {
  beforeEach(() => {
    captured.where = undefined;
  });

  it('monta o WHERE com IS NULL como alternativa ao limiar', async () => {
    const repo = new DrizzleLeadRepository();
    await repo.listNoReply('user-123');

    const where = sqlText(captured.where).replace(/\s+/g, ' ');
    expect(where).toContain('is null');
    expect(where).toContain(' or ');
  });

  it('usa created_at como relógio de reserva (last_interaction ausente)', async () => {
    const repo = new DrizzleLeadRepository();
    await repo.listNoReply('user-123');

    const where = sqlText(captured.where).replace(/\s+/g, ' ');
    expect(where).toContain('last_interaction');
    expect(where).toContain('created_at');
    // Duas comparações: uma para o caso normal, outra para o caso NULL.
    expect(where.match(/</g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('continua excluindo conversas encerradas (closed/lost)', async () => {
    const repo = new DrizzleLeadRepository();
    await repo.listNoReply('user-123');

    const where = sqlText(captured.where);
    expect(where).toContain('closed');
    expect(where).toContain('lost');
  });

  it('respeita o limiar de horas recebido', async () => {
    const repo = new DrizzleLeadRepository();
    const antes = Date.now();
    await repo.listNoReply('user-123', 1);

    const alvo = antes - 60 * 60 * 1000;
    const todos = epochs(sqlText(captured.where));
    expect(todos.length).toBeGreaterThanOrEqual(2);
    expect(todos.some((v) => Math.abs(v - alvo) < 60_000)).toBe(true);
  });
});

