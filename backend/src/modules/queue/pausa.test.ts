import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * FEAT-001 — pausa do serviço (e FIX-018, que ela depende).
 *
 * Regra central: pausar **não pode perder mensagem**. O fluxo é persistir
 * (lead + messages + last_interaction) e só então silenciar. Ao religar, a
 * conversa da janela aparece em "sem resposta" — que é a proposta do produto.
 */

const envState = vi.hoisted(() => ({
  MONITOR_INSTANCE: 'secretary',
  CHECKOUT_URL: 'https://hicleo.com.br/checkout',
  SITE_URL: 'https://hicleo.com.br',
  NODE_ENV: 'test',
  SECRETARY_PHONE: '558597914065',
  SERVICO_PAUSADO: false,
}));

const { sendText, messageRepo, leadService, sessionRepo, userRepo, assistenteService, onboardingService } = vi.hoisted(() => ({
  sendText: vi.fn(),
  messageRepo: {
    save: vi.fn(),
    saveWithMedia: vi.fn(),
    getByLead: vi.fn(),
    getMediaMessages: vi.fn(),
  },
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
  assistenteService: { recognize: vi.fn(), generateConversationalReply: vi.fn() },
  onboardingService: {
    processMessage: vi.fn().mockResolvedValue('pergunta do onboarding'),
    isComplete: vi.fn().mockResolvedValue(false),
    getIntroMessage: vi.fn().mockReturnValue('intro'),
  },
}));

vi.mock('../../container.js', () => ({
  container: {
    logger: {
      child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
      info: vi.fn(), warn: vi.fn(), error: vi.fn(),
    },
    messaging: { sendText },
    messageRepo,
    leadService,
    sessionRepo,
    userRepo,
    assistenteService,
    exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
    ruleEngine: { evaluate: vi.fn().mockResolvedValue('Olá! Como posso ajudar?') },
    trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
    trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
    onboardingService,
    activationService: { validateCode: vi.fn().mockResolvedValue(null) },
    termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
  },
}));

// O processor lê `env.SERVICO_PAUSADO` a cada mensagem, então mutar este objeto
// liga/desliga a pausa sem reimportar o módulo.
vi.mock('../../shared/config/env.js', () => ({ env: envState }));

vi.mock('../ai/nodes/transcribe-audio.js', () => ({ transcribeAudio: vi.fn().mockResolvedValue('') }));
vi.mock('../ai/nodes/interpret-confirmation.js', () => ({ interpretConfirmation: vi.fn() }));
vi.mock('../ai/nodes/generate-client-reply.js', () => ({ generateClientReply: vi.fn() }));

import type { Logger } from '../../shared/logger/logger.js';
import { generateClientReply } from '../ai/nodes/generate-client-reply.js';
import { createMessageProcessor } from './message.processor.js';

const logger = {
  child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  info: vi.fn(), warn: vi.fn(), error: vi.fn(),
} as unknown as Logger;

const DONO = '558591870847';
const CLIENTE = '558588241562';

function job(overrides: Record<string, unknown> = {}) {
  return {
    phone: CLIENTE,
    instance: 'user-user-123',
    text: 'queria um orçamento',
    isSecretaryInstance: false,
    timestamp: Date.now(),
    remoteJid: `${CLIENTE}@s.whatsapp.net`,
    messageKey: 'k1',
    ...overrides,
  } as any;
}

function jobDono(overrides: Record<string, unknown> = {}) {
  return job({
    phone: DONO,
    instance: 'secretary',
    isSecretaryInstance: true,
    text: 'quem tá sem resposta?',
    remoteJid: `${DONO}@s.whatsapp.net`,
    ...overrides,
  });
}


describe('FEAT-001 — pausa do serviço', () => {
  let processor: ReturnType<typeof createMessageProcessor>;

  beforeEach(() => {
    vi.clearAllMocks();
    envState.SERVICO_PAUSADO = false;

    processor = createMessageProcessor(
      {
        logger,
        messaging: { sendText },
        messageRepo,
        leadService,
        sessionRepo,
        userRepo,
        assistenteService,
        exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
        ruleEngine: { evaluate: vi.fn().mockResolvedValue('Olá! Como posso ajudar?') },
        trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
        trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
        onboardingService,
        activationService: { validateCode: vi.fn().mockResolvedValue(null) },
        termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
      } as any,
      logger,
    );

    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'user-123' });
    userRepo.findById.mockResolvedValue({
      id: 'user-123',
      name: 'Ana',
      phone: DONO,
      subscription_status: 'active',
    });
    userRepo.findByPhone.mockResolvedValue({
      id: 'user-123',
      name: 'Ana',
      phone: DONO,
      subscription_status: 'active',
    });
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-1', created_at: new Date() });
    leadService.findByPhone.mockResolvedValue({ id: 'lead-1' });
    messageRepo.save.mockResolvedValue(undefined);
    messageRepo.getByLead.mockResolvedValue([]);
    onboardingService.isComplete.mockResolvedValue(true);
  });

  // CA-2 + CA-4
  it('cliente: silencia mas persiste lead, mensagem e last_interaction', async () => {
    envState.SERVICO_PAUSADO = true;

    await processor(job());

    expect(sendText).not.toHaveBeenCalled();
    expect(generateClientReply).not.toHaveBeenCalled();

    expect(leadService.findOrCreate).toHaveBeenCalled();
    expect(messageRepo.save).toHaveBeenCalledWith('lead-1', 'queria um orçamento', 'inbound');
    expect(leadService.updateLastInteraction).toHaveBeenCalledWith('lead-1');
  });

  // CA-3 + CA-4
  it('dono: silencia mas persiste o inbound', async () => {
    envState.SERVICO_PAUSADO = true;

    await processor(jobDono());

    expect(sendText).not.toHaveBeenCalled();
    expect(messageRepo.save).toHaveBeenCalledWith('lead-1', 'quem tá sem resposta?', 'inbound');
  });

  // CA-10
  it('loga warn com origem e pausado ao silenciar', async () => {
    envState.SERVICO_PAUSADO = true;

    await processor(job());

    const registro = (logger.warn as any).mock.calls.find(
      (c: any[]) => c[0]?.pausado === true,
    );
    expect(registro).toBeDefined();
    expect(registro[0].origem).toBe('cliente');
  });

  // CA-11 — regressão
  it('com a flag desligada responde normalmente', async () => {
    await processor(job());

    expect(sendText).toHaveBeenCalled();
  });

describe('FIX-018 — inbound do dono persistido em qualquer fase', () => {
  let processor: ReturnType<typeof createMessageProcessor>;

  beforeEach(() => {
    vi.clearAllMocks();
    envState.SERVICO_PAUSADO = false;

    processor = createMessageProcessor(
      {
        logger,
        messaging: { sendText },
        messageRepo,
        leadService,
        sessionRepo,
        userRepo,
        assistenteService,
        exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
        ruleEngine: { evaluate: vi.fn() },
        trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
        trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
        onboardingService,
        activationService: { validateCode: vi.fn().mockResolvedValue(null) },
        termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
      } as any,
      logger,
    );

    userRepo.findByPhone.mockResolvedValue({
      id: 'user-123',
      name: 'Ana',
      phone: DONO,
      subscription_status: 'active',
    });
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-1', created_at: new Date() });
    leadService.findByPhone.mockResolvedValue({ id: 'lead-1' });
    messageRepo.save.mockResolvedValue(undefined);
    messageRepo.getByLead.mockResolvedValue([]);
  });

  it('grava o inbound do dono durante o onboarding', async () => {
    onboardingService.isComplete.mockResolvedValue(false);

    await processor(jobDono({ text: 'Salão da Ana' }));

    expect(messageRepo.save).toHaveBeenCalledWith('lead-1', 'Salão da Ana', 'inbound');
    expect(sendText).toHaveBeenCalled();
  });

  it('grava o inbound do dono uma única vez fora do onboarding', async () => {
    onboardingService.isComplete.mockResolvedValue(true);

    await processor(jobDono({ text: 'obrigada!' }));

    const inbound = messageRepo.save.mock.calls.filter((c: any[]) => c[2] === 'inbound');
    expect(inbound).toHaveLength(1);
  });
});

});
