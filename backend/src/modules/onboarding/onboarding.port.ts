import type { OnboardingState, OnboardingStep } from '../../shared/types/index.js';

export interface OnboardingRepository {
  getState(userId: string): Promise<OnboardingState | null>;
  updateStep(userId: string, step: OnboardingStep, data: Record<string, string>): Promise<void>;
  create(userId: string, step: OnboardingStep, data: Record<string, string>): Promise<void>;
  /**
   * Nome de tratamento já conhecido do perfil (criado no pagamento/trial).
   * Usado para não perguntar o nome logo após cumprimentar a pessoa por ele.
   * Retorna '' quando não há nome utilizável (ex: campo vazio ou só telefone).
   */
  getUserDisplayName(userId: string): Promise<string>;
  /**
   * Código de ativação mais recente do usuário, ou null.
   *
   * POR QUE: a mensagem final do onboarding manda o dono para /conectar, e
   * /conectar SEM `?code=` responde "Código de ativação não encontrado" -- o
   * usuário fica sem o QR e não consegue conectar o WhatsApp.
   */
  findActivationCodeByUser(userId: string): Promise<string | null>;
}
