import { eq, and, or, desc, lte, isNull, inArray } from 'drizzle-orm';
import { db } from '../../shared/config/database.js';
import { cancellations, users, whatsappSessions, messages, leads, followUps, rules } from '../../shared/schema.js';
import type { Cancellation, CancellationRepository, UserSubscription } from './cancellation.port.js';

export class DrizzleCancellationRepository implements CancellationRepository {
  /**
   * Converte a linha do Drizzle (camelCase) para `Cancellation` (snake_case).
   *
   * POR QUE: `as unknown as Cancellation` convencia o TypeScript e entregava
   * `user_id`/`cancelled_at` undefined em runtime — o job de expiração lia
   * `record.userId` (que só existia por acidente do cast) e as datas saíam como
   * `Date`, não como ISO string. Ver FIX-007.
   */
  private toCancellation(row: typeof cancellations.$inferSelect): Cancellation {
    return {
      id: row.id,
      user_id: row.userId ?? '',
      cancelled_at: row.cancelledAt?.toISOString() ?? '',
      access_until: row.accessUntil.toISOString(),
      refund_eligible: row.refundEligible ?? false,
      refund_processed: row.refundProcessed ?? false,
      reactivated_at: row.reactivatedAt?.toISOString() ?? null,
    };
  }

  async getCancellation(userId: string): Promise<Cancellation | null> {
    const [data] = await db
      .select()
      .from(cancellations)
      .where(eq(cancellations.userId, userId))
      .orderBy(desc(cancellations.cancelledAt))
      .limit(1);

    return data ? this.toCancellation(data) : null;
  }

  async insertCancellation(
    userId: string,
    accessUntil: Date,
    refundEligible: boolean,
  ): Promise<Cancellation> {
    const [data] = await db
      .insert(cancellations)
      .values({
        userId,
        accessUntil,
        refundEligible,
      })
      .returning();

    if (!data) throw new Error('Erro ao registrar cancelamento');
    return this.toCancellation(data);
  }

  async markReactivated(userId: string, reactivatedAt: Date): Promise<void> {
    // Get the most recent non-reactivated cancellation for the user
    const [latestCancellation] = await db
      .select({ id: cancellations.id })
      .from(cancellations)
      .where(and(eq(cancellations.userId, userId), isNull(cancellations.reactivatedAt)))
      .orderBy(desc(cancellations.cancelledAt))
      .limit(1);

    if (latestCancellation) {
      await db
        .update(cancellations)
        .set({ reactivatedAt })
        .where(eq(cancellations.id, latestCancellation.id));
    }
  }

  async getUserSubscription(userId: string): Promise<UserSubscription | null> {
    const [data] = await db
      .select({
        id: users.id,
        subscription_status: users.subscriptionStatus,
        subscription_started_at: users.subscriptionStartedAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!data) return null;

    // O `select` já apelida em snake_case, mas o mapper continua explícito: é o
    // que garante `subscription_started_at` como ISO string (o banco devolve
    // `Date`) e o default de `subscription_status`, que é nullable no schema.
    return {
      id: data.id,
      subscription_status: data.subscription_status ?? 'active',
      subscription_started_at: data.subscription_started_at?.toISOString() ?? null,
    };
  }

  async updateSubscriptionStatus(userId: string, status: string): Promise<void> {
    await db
      .update(users)
      .set({ subscriptionStatus: status })
      .where(eq(users.id, userId));
  }

  async disconnectAllSessions(userId: string): Promise<void> {
    // FIX-019: "TODAS as sessões" inclui as dos colaboradores (regra de negócio
    // §9: ao expirar a assinatura, desconecta owner + colaboradores). Filtrando só
    // `user_id = dono`, quem estava no número do colaborador continuava sendo
    // atendido de graça depois da expiração.
    await db
      .update(whatsappSessions)
      .set({ status: 'disconnected' })
      .where(
        and(
          or(
            eq(whatsappSessions.userId, userId),
            inArray(
              whatsappSessions.userId,
              db.select({ id: users.id }).from(users).where(eq(users.ownerUserId, userId)),
            ),
          ),
          eq(whatsappSessions.status, 'active'),
        ),
      );
  }

  async findExpiredSubscriptions(): Promise<Cancellation[]> {
    const now = new Date();
    const data = await db
      .select()
      .from(cancellations)
      .where(and(isNull(cancellations.reactivatedAt), lte(cancellations.accessUntil, now)));

    // Filter to only users still in 'cancelled' status (not yet 'expired')
    const results: Cancellation[] = [];
    for (const record of data) {
      const cancelamento = this.toCancellation(record);
      const sub = await this.getUserSubscription(cancelamento.user_id);
      if (sub && sub.subscription_status === 'cancelled') {
        results.push(cancelamento);
      }
    }
    return results;
  }

  async findPastGracePeriod(graceDays: number): Promise<Cancellation[]> {
    const graceDate = new Date(Date.now() - graceDays * 24 * 60 * 60 * 1000);
    const data = await db
      .select()
      .from(cancellations)
      .where(and(isNull(cancellations.reactivatedAt), lte(cancellations.accessUntil, graceDate)));

    // Filter to only users in 'expired' status (not yet purged)
    const results: Cancellation[] = [];
    for (const record of data) {
      const cancelamento = this.toCancellation(record);
      const sub = await this.getUserSubscription(cancelamento.user_id);
      if (sub && sub.subscription_status === 'expired') {
        results.push(cancelamento);
      }
    }
    return results;
  }

  async purgeUserData(userId: string): Promise<void> {
    await db.transaction(async (tx) => {
      // Get all lead IDs for this user to delete their messages
      const userLeads = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.userId, userId));

      if (userLeads.length > 0) {
        const leadIds = userLeads.map((l) => l.id);
        await tx.delete(messages).where(inArray(messages.leadId, leadIds));
      }

      await tx.delete(leads).where(eq(leads.userId, userId));
      await tx.delete(followUps).where(eq(followUps.userId, userId));
      await tx.delete(rules).where(eq(rules.userId, userId));
      await tx.delete(whatsappSessions).where(eq(whatsappSessions.userId, userId));
      await tx.delete(cancellations).where(eq(cancellations.userId, userId));
    });

    await this.updateSubscriptionStatus(userId, 'purged');
  }
}
