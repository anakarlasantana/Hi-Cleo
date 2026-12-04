import { eq, and } from 'drizzle-orm';
import { db } from '../../shared/config/database.js';
import { rules } from '../../shared/schema.js';
import type { RuleRepository } from './rules.port.js';
import type { Rule } from '../../shared/types/index.js';

export class DrizzleRuleRepository implements RuleRepository {
  /**
   * Converte a linha do Drizzle (camelCase) para `Rule` (snake_case).
   *
   * POR QUE: `as unknown as Rule[]` convencia o TypeScript e entregava
   * `user_id` undefined em runtime (Drizzle devolve `userId`). O compilador
   * passa a cobrar o mapeamento: campo novo na tabela não entra no tipo sem
   * mapper. Ver FIX-007.
   */
  private toRule(row: typeof rules.$inferSelect): Rule {
    return {
      id: row.id,
      // `userId` e `active` são nullable no schema (referência + default).
      user_id: row.userId ?? '',
      condition: row.condition,
      response: row.response,
      active: row.active ?? true,
    };
  }

  async listActive(userId: string): Promise<Rule[]> {
    const data = await db
      .select()
      .from(rules)
      .where(and(eq(rules.userId, userId), eq(rules.active, true)));

    return data.map((row) => this.toRule(row));
  }

  async create(userId: string, condition: string, response: string): Promise<Rule> {
    const [data] = await db
      .insert(rules)
      .values({ userId, condition, response, active: true })
      .returning();

    if (!data) throw new Error('Erro ao criar regra');
    return this.toRule(data);
  }

  async insertMany(rulesList: Array<{ user_id: string; condition: string; response: string; active: boolean }>): Promise<void> {
    if (rulesList.length > 0) {
      await db.insert(rules).values(
        rulesList.map((r) => ({
          userId: r.user_id,
          condition: r.condition,
          response: r.response,
          active: r.active,
        })),
      );
    }
  }
}
