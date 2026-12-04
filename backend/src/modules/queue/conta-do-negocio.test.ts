import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * FIX-019 — CA-1: a Cleo responde com o negócio da CONTA.
 *
 * O caso real: dona de salão no plano Equipe conecta o número da atendente. O
 * cliente pergunta o preço nesse número. `user` na sessão é a ATENDENTE, que não
 * tem perfil de negócio — então `getBusiness(user.id)` devolvia vazio (ou o perfil
 * quase vazio criado no convite) e a resposta saía genérica, mesmo com preço e
 * serviço configurados pela dona.
 *
 * Aqui o mock registra COM QUAL id o repositório foi chamado. É a asserção que
 * separa "funcionou por acaso" de "resolveu a conta certa".
 */

const envState = vi.hoisted(() => ({
  MONITOR_INSTANCE: 'secretary',
  SECRETARY_PHONE: '558597914065',
  SITE_URL: 'https://hicleo.com.br',
  CHECKOUT_URL: 'https://hicleo.com.br/checkout',
  NODE_ENV: 'test',
  SERVICO_PAUSADO: false,
}));

const { messageRepo, leadService, sessionRepo, userRepo, sendText } = vi.hoisted(() => ({
  messageRepo: { save: vi.fn(), saveWithMedia: vi.fn(), getByLead: vi.fn(), getMediaMessages: vi.fn() },
  leadService: {
    findOrCreate: vi.fn(),
    updateLastInteraction: vi.fn(),
    findByPhone: vi.fn(),
    searchByName: vi.fn(),
    listNoReply: vi.fn().mockResolvedValue([]),
    listByStatus: vi.fn().mockResolvedValue([]),
    listToday: vi.fn().mockResolvedValue([]),
  },
  sessionRepo: { findByInstance: vi.fn(), findByUserId: vi.fn() },
  userRepo: { findById: vi.fn(), getBusiness: vi.fn(), findByPhone: vi.fn() },
  sendText: vi.fn(),
}));

vi.mock('../../container.js', () => ({
  container: {
    logger: { child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    messaging: { sendText },
    messageRepo,
    leadService,
    sessionRepo,
    userRepo,
    assistenteService: { recognize: vi.fn(), generateConversationalReply: vi.fn() },
    exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
    ruleEngine: { evaluate: vi.fn().mockResolvedValue(null) },
    trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
    trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
    onboardingService: { processMessage: vi.fn(), isComplete: vi.fn(), getIntroMessage: vi.fn() },
    activationService: { validateCode: vi.fn().mockResolvedValue(null) },
    termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
  },
}));

vi.mock('../../shared/config/env.js', () => ({ env: envState }));
vi.mock('../ai/nodes/transcribe-audio.js', () => ({ transcribeAudio: vi.fn().mockResolvedValue('') }));
vi.mock('../ai/nodes/interpret-confirmation.js', () => ({ interpretConfirmation: vi.fn() }));
vi.mock('../ai/nodes/generate-client-reply.js', () => ({
  generateClientReply: vi.fn().mockResolvedValue('resposta gerada'),
}));

import type { Logger } from '../../shared/logger/logger.js';
import { createMessageProcessor } from './message.processor.js';
import { generateClientReply } from '../ai/nodes/generate-client-reply.js';

const logger = {
  child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  info: vi.fn(), warn: vi.fn(), error: vi.fn(),
} as unknown as Logger;

function buildContainer() {
  return {
    logger,
    messaging: { sendText },
    messageRepo,
    leadService,
    sessionRepo,
    userRepo,
    assistenteService: { recognize: vi.fn(), generateConversationalReply: vi.fn() },
    exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
    ruleEngine: { evaluate: vi.fn().mockResolvedValue(null) },
    trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
    trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
    onboardingService: { processMessage: vi.fn(), isComplete: vi.fn(), getIntroMessage: vi.fn() },
    activationService: { validateCode: vi.fn().mockResolvedValue(null) },
    termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
  } as any;
}

function job(phone: string) {
  return {
    phone,
    instance: 'user-atendente-1',
    text: 'quanto custa o corte?',
    isSecretaryInstance: false,
    timestamp: Date.now(),
    remoteJid: `${phone}@s.whatsapp.net`,
    messageKey: 'k1',
  } as any;
}

describe('FIX-019 CA-1 — getBusiness é chamado com a CONTA, não com a sessão', () => {
  let processor: ReturnType<typeof createMessageProcessor>;

  beforeEach(() => {
    vi.clearAllMocks();
    processor = createMessageProcessor(buildContainer(), logger);
    messageRepo.save.mockResolvedValue(undefined);
    messageRepo.getByLead.mockResolvedValue([]);
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-1', created_at: new Date() });
  });

  it('colaborador: busca o negócio do DONO', async () => {
    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'colab-1' });
    userRepo.findById.mockResolvedValue({
      id: 'colab-1',
      name: 'Jéssica',
      phone: '5585911112222',
      owner_user_id: 'dono-1',      // ← é colaboradora
      subscription_status: 'active',
    });
    userRepo.getBusiness.mockResolvedValue(null); // encerra o fluxo, só quero o argumento

    await processor(job('558588241562'));

    expect(userRepo.getBusiness).toHaveBeenCalledWith('dono-1');
    expect(userRepo.getBusiness).not.toHaveBeenCalledWith('colab-1');
  });

  it('dono Solo: busca o próprio negócio (sem owner_user_id)', async () => {
    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'dono-9' });
    userRepo.findById.mockResolvedValue({
      id: 'dono-9',
      name: 'Joaquim',
      phone: '5585911113333',
      owner_user_id: null,
      subscription_status: 'active',
    });
    userRepo.getBusiness.mockResolvedValue(null);

    await processor(job('558588241562'));

    expect(userRepo.getBusiness).toHaveBeenCalledWith('dono-9');
  });
});

describe('FIX-019 CA-1 — o nome na apresentacao vem da CONTA', () => {
  let processor: ReturnType<typeof createMessageProcessor>;

  beforeEach(() => {
    vi.clearAllMocks();
    processor = createMessageProcessor(buildContainer(), logger);
    messageRepo.save.mockResolvedValue(undefined);
    messageRepo.getByLead.mockResolvedValue([]);
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-1', created_at: new Date() });
    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'colab-1' });
    messageRepo.save.mockResolvedValue(undefined);
  });

  it('colaborador: a Cleo se apresenta como assistente do DONO, nao do atendente', async () => {
    userRepo.findById
      .mockResolvedValueOnce({
        id: 'colab-1', name: 'Jessica Alves', phone: '5585911112222',
        owner_user_id: 'dono-1', subscription_status: 'active',
      })
      .mockResolvedValueOnce({
        id: 'dono-1', name: 'Carla Mendes', phone: '5585933334444',
        owner_user_id: null, subscription_status: 'active',
      });

    userRepo.getBusiness.mockResolvedValue({
      id: 'biz-1', name: 'Salao Bella Vita', services: 'Corte R$ 45',
      target_audience: 'mulheres', tone_of_voice: 'friendly_professional',
      business_hours_start: '09:00', business_hours_end: '19:00',
    });

    await processor(job('558588241562'));

    const ctx = (generateClientReply as any).mock.calls[0]?.[1];
    expect(ctx?.ownerName).toBe('Carla Mendes');
    expect(ctx?.ownerName).not.toBe('Jessica Alves');
  });
});
