import { eq, and, or, gte, lt, ne, ilike, sql, isNull } from 'drizzle-orm';
import { db } from '../../shared/config/database.js';
import { leads, messages } from '../../shared/schema.js';
import type { LeadRepository } from './leads.port.js';
import type { Lead, LeadStatus } from '../../shared/types/index.js';

export class DrizzleLeadRepository implements LeadRepository {
  /**
   * Converte a linha do Drizzle (camelCase) para o tipo `Lead` (snake_case).
   *
   * Sem isso, `lead.created_at` vinha undefined — o aviso de “cliente novo” ao
   * dono nunca disparava e a métrica `leads_captured` do trial ficava zerada.
   */
  private toLead(row: typeof leads.$inferSelect): Lead {
    return {
      id: row.id,
      user_id: row.userId ?? '',
      name: row.name,
      phone: row.phone,
      status: (row.status ?? 'new') as LeadStatus,
      last_interaction: row.lastInteraction?.toISOString(),
      opt_out_at: row.optOutAt?.toISOString() ?? null,
      opt_out_reason: row.optOutReason ?? null,
      created_at: row.createdAt?.toISOString() ?? '',
    };
  }

  async findByUserAndPhone(userId: string, phone: string): Promise<Lead | null> {
    const [data] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.userId, userId), eq(leads.phone, phone)))
      .limit(1);

    return data ? this.toLead(data) : null;
  }

  async create(userId: string, phone: string, name?: string): Promise<Lead> {
    const [data] = await db
      .insert(leads)
      .values({
        userId,
        phone,
        name: name || phone,
        status: 'new',
      })
      .returning();

    if (!data) throw new Error('Erro ao criar lead');
    return this.toLead(data);
  }

  async listByStatus(userId: string, status: LeadStatus): Promise<Lead[]> {
    const data = await db
      .select()
      .from(leads)
      .where(and(eq(leads.userId, userId), eq(leads.status, status)))
      .orderBy(sql`${leads.lastInteraction} DESC`);

    return data.map((row) => this.toLead(row));
  }

  async listToday(userId: string): Promise<Lead[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const data = await db
      .select()
      .from(leads)
      .where(and(eq(leads.userId, userId), gte(leads.createdAt, today)));

    return data.map((row) => this.toLead(row));
  }

  async listNoReply(userId: string, hoursThreshold = 48): Promise<Lead[]> {
    const threshold = new Date(Date.now() - hoursThreshold * 60 * 60 * 1000);

    // "Sem resposta" = a conversa esfriou: o cliente não fala há mais de
    // `hoursThreshold` horas. `last_interaction` só é atualizado em inbound
    // (`message.processor`), então ele é o relógio da conversa — é o que permite
    // inferir "assunto acabou" sem olhar a direção da última mensagem.
    //
    // `last_interaction IS NULL` precisa de tratamento próprio (FIX-011):
    // em SQL `NULL < timestamp` é NULL, não TRUE, então o lead ficava invisível
    // para sempre. Provado em produção em 05/12/2026 — o lead 558591870847 tinha
    // `last_interaction` NULL e nunca aparecia na lista. Para esses, o relógio
    // passa a ser `created_at`.
    const data = await db
      .select()
      .from(leads)
      .where(
        and(
          eq(leads.userId, userId),
          or(
            lt(leads.lastInteraction, threshold),
            and(isNull(leads.lastInteraction), lt(leads.createdAt, threshold)),
          ),
          ne(leads.status, 'closed'),
          ne(leads.status, 'lost'),
        ),
      );

    return data.map((row) => this.toLead(row));
  }

  async updateStatus(leadId: string, status: LeadStatus): Promise<void> {
    const result = await db
      .update(leads)
      .set({ status })
      .where(eq(leads.id, leadId));

    if (result.rowCount === 0) throw new Error('Erro ao atualizar lead');
  }

  async updateLastInteraction(leadId: string): Promise<void> {
    const result = await db
      .update(leads)
      .set({ lastInteraction: new Date() })
      .where(eq(leads.id, leadId));

    if (result.rowCount === 0) throw new Error('Erro ao atualizar interação');
  }

  async markOptOut(leadId: string, reason?: string | null): Promise<void> {
    await db
      .update(leads)
      .set({ optOutAt: new Date(), optOutReason: reason ?? null })
      .where(eq(leads.id, leadId));
  }

  async clearOptOut(leadId: string): Promise<void> {
    await db
      .update(leads)
      .set({ optOutAt: null, optOutReason: null })
      .where(eq(leads.id, leadId));
  }

  async searchByName(userId: string, name: string): Promise<Lead[]> {
    const data = await db
      .select()
      .from(leads)
      .where(and(eq(leads.userId, userId), ilike(leads.name, `%${name}%`)))
      .limit(5);

    return data.map((row) => this.toLead(row));
  }
}
