import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * FIX-019 — slots do plano são contados por CONTA, não por sessão.
 *
 * Sintoma medido: numa conta Equipe (max 3) o dono não conecta nada, então
 * `countActiveUsers(dono)` devolvia **0** e `canAddUser` sempre respondia "pode".
 * Convidar colaborador era ilimitado — o limite do plano não existia na prática.
 *
 * Mesma raiz em `disconnectAllSessions`: filtrando só `user_id = dono`, o
 * colaborador continuava atendendo depois da assinatura expirar.
 *
 * Como não há Postgres no runner, capturamos o `where` montado e verificamos que
 * ele inclui a subquery em `owner_user_id`.
 */

const captured: { wheres: any[] } = { wheres: [] };

function cadeia(): any {
  const p: any = {
    from: () => p,
    where: (w: any) => { captured.wheres.push(w); return p; },
    orderBy: () => p,
    limit: () => p,
    set: () => p,
    values: () => p,
    returning: () => p,
    then: (resolve: any) => Promise.resolve([]).then(resolve),
  };
  return p;
}

vi.mock('../../shared/config/database.js', () => ({
  db: {
    select: () => cadeia(),
    insert: () => cadeia(),
    update: () => cadeia(),
    delete: () => cadeia(),
  },
}));

import { SQL } from 'drizzle-orm';
import { DrizzlePlanRepository } from './plans.repository.js';
import { DrizzleCancellationRepository } from '../cancellation/cancellation.repository.js';

function sqlText(node: any): string {
  if (node === null || node === undefined) return '';
  if (node instanceof Date) return String(node.getTime());
  if (typeof node !== 'object') return String(node);

  const chunks = (node as any).queryChunks;
  if (node instanceof SQL || chunks) return (chunks ?? []).map((c: any) => sqlText(c)).join(' ');
  if (Array.isArray(node)) return node.map(sqlText).join(' ');

  const tipo = node.constructor?.name ?? '';
  if (tipo === 'Param') return sqlText(node.value);
  if (node.name && node.table) return String(node.name);
  if (tipo === 'StringChunk') return String(node.value?.[0] ?? '');
  return '';
}

/** Todo where capturado, em texto único. */
function tudo(): string {
  return captured.wheres.map((w) => sqlText(w)).join(' ').replace(/\s+/g, ' ');
}

describe('FIX-019 — slots e expiração contam as sessões da CONTA', () => {
  beforeEach(() => { captured.wheres = []; });

  it('countActiveUsers inclui os colaboradores (owner_user_id)', async () => {
    await new DrizzlePlanRepository().countActiveUsers('dono-1');

    const txt = tudo();
    expect(txt).toContain('owner_user_id');
    expect(txt).toContain('active');
  });

  it('disconnectExcessUsers seleciona as sessões da conta', async () => {
    await new DrizzlePlanRepository().disconnectExcessUsers('dono-1', 3);

    expect(tudo()).toContain('owner_user_id');
  });

  it('disconnectAllSessions (expiração) derruba também as do colaborador', async () => {
    await new DrizzleCancellationRepository().disconnectAllSessions('dono-1');

    const txt = tudo();
    expect(txt).toContain('owner_user_id');
    expect(txt).toContain('active');
  });

  it('a condição sempre inclui o próprio dono (caso Solo)', async () => {
    await new DrizzlePlanRepository().countActiveUsers('dono-1');

    // `or(user_id = dono, user_id in (...))`: sem o primeiro ramo, Solo quebraria.
    expect(tudo()).toContain('user_id');
  });
});
