import { eq, and, lte, lt, isNull, or, inArray } from 'drizzle-orm';
import { db } from '../../shared/config/database.js';
import { followUps, leads } from '../../shared/schema.js';
import type { FollowUpRepository } from './follow-up.port.js';
import type { FollowUp, Lead } from '../../shared/types/index.js';

export class DrizzleFollowUpRepository implements FollowUpRepository {
  async schedule(leadId: string, userId: string, date: Date): Promise<FollowUp> {
    const [data] = await db
      .insert(followUps)
      .values({ leadId, userId, scheduledAt: date, status: 'pending' })
      .returning();

    if (!data) throw new Error('Erro ao agendar follow-up');
    return this.toFollowUp(data);
  }

  async cancelForLead(leadId: string): Promise<void> {
    await db
      .update(followUps)
      .set({ status: 'cancelled' })
      .where(and(eq(followUps.leadId, leadId), eq(followUps.status, 'pending')));
  }

  async getDue(): Promise<FollowUp[]> {
    const now = new Date();
    const data = await db
      .select()
      .from(followUps)
      .where(and(eq(followUps.status, 'pending'), lte(followUps.scheduledAt, now)));

    return data.map((row) => this.toFollowUp(row));
  }

  async markSent(followUpId: string): Promise<void> {
    await db
      .update(followUps)
      .set({ status: 'sent' })
      .where(eq(followUps.id, followUpId));
  }

  /**
   * Leads que ficaram sem resposta além de `hoursThreshold`.
   *
   * POR QUE o `isNull` é obrigatório: em SQL, `NULL < timestamp` avalia como
   * **NULL, não TRUE** — o `WHERE` descarta a linha. Todo lead recém-criado tem
   * `last_interaction = NULL`, então a versão anterior (só `lt`) tornava
   * INVISÍVEL justamente o caso mais crítico: cliente que falou e nunca foi
   * respondido. Medido em 05/12/2026: `follow_ups = 0` com 20 mensagens trocadas.
   *
   * Sem `last_interaction`, o relógio do acompanhamento é `created_at` — é o
   * que separa "acabou de chegar" de "está abandonado há dias".
   */
  async checkStaleLeads(userId: string, hoursThreshold = 48): Promise<Lead[]> {
    const threshold = new Date(Date.now() - hoursThreshold * 60 * 60 * 1000);
    const data = await db
      .select()
      .from(leads)
      .where(
        and(
          eq(leads.userId, userId),
          or(
            isNull(leads.lastInteraction),
            lt(leads.lastInteraction, threshold),
          ),
          inArray(leads.status, ['new', 'hot']),
        ),
      );

    return data.map((row) => this.toLead(row));
  }

  /**
   * Drizzle devolve camelCase; o port usa snake_case. O `.harness` proíbe
   * `as unknown as Type` — sem o mapa, `last_interaction` chega undefined e o
   * alerta de follow-up sai sem contexto (mesma classe do FIX-001).
   */
  private toLead(row: typeof leads.$inferSelect): Lead {
    return {
      id: row.id,
      user_id: row.userId!,
      name: row.name,
      phone: row.phone,
      status: (row.status ?? 'new') as Lead['status'],
      last_interaction: row.lastInteraction ? row.lastInteraction.toISOString() : undefined,
      opt_out_at: row.optOutAt ? row.optOutAt.toISOString() : null,
      opt_out_reason: row.optOutReason ?? null,
      created_at: (row.createdAt ?? new Date()).toISOString(),
    };
  }

  private toFollowUp(row: typeof followUps.$inferSelect): FollowUp {
    return {
      id: row.id,
      lead_id: row.leadId!,
      user_id: row.userId!,
      scheduled_at: row.scheduledAt.toISOString(),
      status: (row.status ?? 'pending') as FollowUp['status'],
      created_at: (row.createdAt ?? new Date()).toISOString(),
    };
  }
}

