import { eq, desc } from 'drizzle-orm';
import { db } from '../../shared/config/database.js';
import { onboardingStates, users, activationCodes } from '../../shared/schema.js';
import type { OnboardingRepository } from './onboarding.port.js';
import { ONBOARDING_STEPS, type OnboardingState, type OnboardingStep } from '../../shared/types/index.js';

/**
 * `step` vem do banco como `text`. Validar contra a lista canônica evita o
 * `as OnboardingStep` (assert sem runtime check): se o banco trouxer um valor
 * desconhecido, voltamos ao início do onboarding em vez de deixar o switch
 * cair no `default` com um valor inválido circulando como se fosse válido.
 */
function toStep(value: string): OnboardingStep {
  return (ONBOARDING_STEPS as readonly string[]).includes(value)
    ? (value as OnboardingStep)
    : 'awaiting_intro_confirmation';
}

/**
 * `data` é `jsonb` e chega como `unknown`. O contrato é `Record<string, string>`,
 * então normalizamos: objeto entra, valores viram string, qualquer outra coisa
 * vira `{}`. Antes o cast entregava o JSON cru, e um número/`null` gravado por
 * engano chegava à IA como se fosse texto.
 */
function normalizarData(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const saida: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(value as Record<string, unknown>)) {
    saida[chave] = typeof valor === 'string' ? valor : String(valor ?? '');
  }
  return saida;
}

export class DrizzleOnboardingRepository implements OnboardingRepository {
  /**
   * Converte a linha do Drizzle (camelCase) para `OnboardingState` (snake_case).
   *
   * POR QUE: `as unknown as OnboardingState` convencia o TypeScript e entregava
   * `user_id`/`updated_at` undefined em runtime. Ver FIX-007.
   */
  private toOnboardingState(row: typeof onboardingStates.$inferSelect): OnboardingState {
    return {
      id: row.id,
      user_id: row.userId ?? '',
      step: toStep(row.step),
      // `data` é jsonb e chega como `unknown`: só aceitamos objeto de strings.
      data: normalizarData(row.data),
      updated_at: row.updatedAt?.toISOString() ?? '',
    };
  }

  async getState(userId: string): Promise<OnboardingState | null> {
    const [data] = await db
      .select()
      .from(onboardingStates)
      .where(eq(onboardingStates.userId, userId))
      .limit(1);

    return data ? this.toOnboardingState(data) : null;
  }

  async updateStep(userId: string, step: OnboardingStep, data: Record<string, string>): Promise<void> {
    await db
      .update(onboardingStates)
      .set({ step, data, updatedAt: new Date() })
      .where(eq(onboardingStates.userId, userId));
  }

  async create(userId: string, step: OnboardingStep, data: Record<string, string>): Promise<void> {
    await db.insert(onboardingStates).values({ userId, step, data });
  }

  async getUserDisplayName(userId: string): Promise<string> {
    const [row] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const name = (row?.name || '').trim();
    // Telefone não serve como nome de tratamento
    if (!name || /^\+?\d[\d\s-]*$/.test(name)) return '';
    return name;
  }

  /**
   * Código de ativação mais recente do usuário.
   *
   * POR QUE: a mensagem final do onboarding manda o dono para /conectar, e
   * /conectar SEM `?code=` responde "Código de ativação não encontrado" -- o
   * usuário fica sem QR e não consegue conectar o WhatsApp.
   */
  async findActivationCodeByUser(userId: string): Promise<string | null> {
    const [row] = await db
      .select({ code: activationCodes.code })
      .from(activationCodes)
      .where(eq(activationCodes.userId, userId))
      .orderBy(desc(activationCodes.createdAt))
      .limit(1);

    return row?.code ?? null;
  }
}
