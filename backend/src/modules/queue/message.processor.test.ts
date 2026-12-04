import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted para o vi.mock enxergar) ────────────────────────────────

const { sendText, messageRepo, leadService, sessionRepo, userRepo, assistenteService, onboardingService } = vi.hoisted(() => ({
  sendText: vi.fn(),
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
  assistenteService: { recognize: vi.fn(), generateConversationalReply: vi.fn() },
  onboardingService: {
    processMessage: vi.fn().mockResolvedValue('resposta do onboarding'),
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
    ruleEngine: { evaluate: vi.fn().mockResolvedValue(null) },
    trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
    trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
    // FIX-003: o onboarding do dono passou a receber o pushName do WhatsApp.
    onboardingService,
    activationService: { validateCode: vi.fn().mockResolvedValue({ id: 'ac-1', code: 'ATIVAR-X' }) },
    termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
  },
}));

vi.mock('../../shared/config/env.js', () => ({
  env: {
    MONITOR_INSTANCE: 'secretary',
    CHECKOUT_URL: 'https://hicleo.com.br/checkout',
    SITE_URL: 'https://hicleo.com.br',
    NODE_ENV: 'test',
    // FIX-012: o número da Cleo não pode virar lead nem receber resposta.
    SECRETARY_PHONE: '558597914065',
  },
}));

// Nós de IA que dependem de rede — não são o alvo destes testes
vi.mock('../ai/nodes/transcribe-audio.js', () => ({ transcribeAudio: vi.fn().mockResolvedValue('') }));
vi.mock('../ai/nodes/interpret-confirmation.js', () => ({ interpretConfirmation: vi.fn() }));
vi.mock('../ai/nodes/generate-client-reply.js', () => ({ generateClientReply: vi.fn() }));

import type { Logger } from '../../shared/logger/logger.js';
import { generateClientReply } from '../ai/nodes/generate-client-reply.js';
import { createMessageProcessor } from './message.processor.js';

// ─── Helpers ───────────────────────────────────────────────────────────────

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
    assistenteService,
    exclusionRepo: { isExcluded: vi.fn().mockResolvedValue(false) },
    ruleEngine: { evaluate: vi.fn().mockResolvedValue(null) },
    trialService: { checkTrialStatus: vi.fn().mockReturnValue({ isValid: true }) },
    trialRepo: { findByPhone: vi.fn().mockResolvedValue(null), incrementResponses: vi.fn() },
    // FIX-003: o caminho do DONO (instância secretary) usa estes serviços.
    onboardingService,
    activationService: { validateCode: vi.fn().mockResolvedValue(null) },
    termsConsentService: { requiresConsent: vi.fn().mockResolvedValue(false), register: vi.fn() },
  } as any;
}

function jobData(overrides: Record<string, unknown> = {}) {
  return {
    phone: '5511999998888',
    instance: 'user-user-123',
    text: 'quem tá sem resposta?',
    isSecretaryInstance: false,
    timestamp: Date.now(),
    remoteJid: '5511999998888@s.whatsapp.net',
    messageKey: 'msg-1',
    webhookKey: { remoteJid: '5511999998888@s.whatsapp.net', fromMe: false, id: 'msg-1' },
    ...overrides,
  } as any;
}

// ─── Testes ────────────────────────────────────────────────────────────────

describe('MessageProcessor — mensagens na instância do usuário', () => {
  let processor: ReturnType<typeof createMessageProcessor>;
  let container: any;

  beforeEach(() => {
    vi.clearAllMocks();
    container = buildContainer();
    processor = createMessageProcessor(container, logger);

    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'user-123' });
    userRepo.findById.mockResolvedValue({
      id: 'user-123',
      name: 'Ana',
      phone: '5511999998888', // mesmo número conectado (dono)
      subscription_status: 'active',
    });
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-1', created_at: new Date(Date.now() - 60_000) });
    messageRepo.save.mockResolvedValue(undefined);
  });

  it('ignores messages for unknown instances', async () => {
    sessionRepo.findByInstance.mockResolvedValue(null);

    await processor(jobData());

    expect(leadService.findOrCreate).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  // BUG: o dono mandando mensagem no próprio número conectado virava "lead" e
  // recebia resposta de atendimento ao cliente ("o responsável vai te responder").
  it('does not treat the owner as a client lead', async () => {
    assistenteService.recognize.mockResolvedValue({ type: 'unknown', entities: {}, confidence: 0.2 });
    assistenteService.generateConversationalReply.mockResolvedValue('Oi Ana! Aqui é a Cleo, sua secretária.');

    await processor(jobData({ text: 'oi cleo' }));

    // O lead criado é o de auditoria do dono, não um cliente
    expect(leadService.findOrCreate).toHaveBeenCalledWith('user-123', '5511999998888', 'Ana');
    // Não passou pelo gerador de resposta para cliente
    expect(generateClientReply).not.toHaveBeenCalled();
  });

  it('replies to the owner through the instance that received the message', async () => {
    assistenteService.recognize.mockResolvedValue({ type: 'unknown', entities: {}, confidence: 0.2 });
    assistenteService.generateConversationalReply.mockResolvedValue('Oi Ana! Aqui é a Cleo, sua secretária.');

    await processor(jobData({ text: 'oi cleo' }));

    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText.mock.calls[0][0]).toMatchObject({
      instance: 'user-user-123', // NÃO 'secretary'
      to: '5511999998888',
    });
  });

  it('matches the owner phone even when stored without country code', async () => {
    userRepo.findById.mockResolvedValue({
      id: 'user-123', name: 'Ana', phone: '11999998888', subscription_status: 'active',
    });
    assistenteService.recognize.mockResolvedValue({ type: 'unknown', entities: {}, confidence: 0.2 });
    assistenteService.generateConversationalReply.mockResolvedValue('Oi Ana! Tudo certo por aqui.');

    await processor(jobData({ text: 'oi cleo' }));

    expect(generateClientReply).not.toHaveBeenCalled();
    expect(sendText.mock.calls[0][0].instance).toBe('user-user-123');
  });

  it('persists the owner reply before sending (persist-then-dispatch)', async () => {
    assistenteService.recognize.mockResolvedValue({ type: 'unknown', entities: {}, confidence: 0.2 });
    assistenteService.generateConversationalReply.mockResolvedValue('Oi Ana! Aqui é a Cleo.');

    await processor(jobData({ text: 'oi cleo' }));

    expect(messageRepo.save).toHaveBeenCalledWith('lead-1', 'Oi Ana! Aqui é a Cleo.', 'outbound');
    const saveOrder = messageRepo.save.mock.invocationCallOrder.at(-1)!;
    const sendOrder = sendText.mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(sendOrder);
  });

  it('still treats a real client as a lead', async () => {
    userRepo.getBusiness.mockResolvedValue(null); // onboarding incompleto → não responde
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-client', created_at: new Date(Date.now() - 60_000) });

    await processor(jobData({ phone: '5521988887777', text: 'oi, tudo bem?' }));

    expect(leadService.findOrCreate).toHaveBeenCalledWith('user-123', '5521988887777', undefined);
    expect(sendText).not.toHaveBeenCalled();
  });
});


/**
 * Regressão do FIX-003 CA-4 (05/12/2026): `handleSecretaryMessage` não recebia
 * `pushName`, então o onboarding do DONO era o único lugar do sistema onde o
 * nome do perfil do WhatsApp não existia — e a Cleo respondia "Vi que seu nome
 * é Seu Nome". O pushName precisa atravessar os três saltos: webhook →
 * processor → onboardingService.processMessage.
 */
describe('pushName chega ao onboarding do dono', () => {
  it('repassa o pushName do webhook ao onboardingService.processMessage', async () => {
    userRepo.findByPhone.mockResolvedValue({
      id: 'user-1', phone: '558591870847', name: null,
      subscription_status: 'active', plan: 'solo',
    });
    

    const loggerStub = { child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any;
    const processor = createMessageProcessor(buildContainer() as any, loggerStub);

    await processor({
      phone: '558591870847',
      instance: 'secretary',
      text: 'bora',
      pushName: 'Ana Karla',
      isSecretaryInstance: true,
      timestamp: Date.now(),
      remoteJid: '558591870847@s.whatsapp.net',
      messageKey: 'k1',
    } as any);

    const chamadas = onboardingService.processMessage.mock.calls;
    expect(chamadas.length).toBeGreaterThan(0);
    expect(chamadas[0][2]).toBe('Ana Karla');
  });

/**
 * FIX-017 — a guarda de loop faltava no caminho do DONO (05/12/2026).
 *
 * O FIX-014 colocou a guarda em `handleUserWhatsAppMessage` (caminho do cliente),
 * mas a conversa dono ↔ Cleo acontece em `handleSecretaryMessage` — função
 * separada. Resultado em produção: "Não entendi bem" 3× em 8 segundos, cada
 * volta custando uma chamada de IA.
 */
describe('MessageProcessor — guarda de loop no caminho do dono (FIX-017)', () => {
  let processor: ReturnType<typeof createMessageProcessor>;
  let container: any;

  beforeEach(() => {
    vi.clearAllMocks();
    container = buildContainer();
    processor = createMessageProcessor(container, logger);

    userRepo.findByPhone.mockResolvedValue({
      id: 'user-123',
      name: 'Ana Karla',
      phone: '558591870847',
      subscription_status: 'active',
    });
    leadService.findByPhone.mockResolvedValue({ id: 'lead-dono' });
    messageRepo.save.mockResolvedValue(undefined);
    messageRepo.getByLead.mockResolvedValue([]);
    // onboarding concluído: garante que a mensagem iria para o fluxo de comando
    container.onboardingService.isComplete.mockResolvedValue(true);
    container.termsConsentService.requiresConsent.mockResolvedValue(false);
  });

  it('silencia auto-resposta na instância secretary sem chamar IA', async () => {
    await processor({
      phone: '558591870847',
      instance: 'secretary',
      text: 'Olá! 😊 Sou a assistente de Seu Nome. Já anotei seu contato e vamos te retornar em breve!',
      isSecretaryInstance: true,
      timestamp: Date.now(),
      remoteJid: '558591870847@s.whatsapp.net',
      messageKey: 'k1',
    } as any);

    expect(sendText).not.toHaveBeenCalled();
    expect(assistenteService.recognize).not.toHaveBeenCalled();
    expect(assistenteService.generateConversationalReply).not.toHaveBeenCalled();
    expect(onboardingService.processMessage).not.toHaveBeenCalled();
    // Nada persistido como resposta: o silêncio não gera histórico de saída.
    expect(messageRepo.save).not.toHaveBeenCalled();
  });

  it('silencia repetição na instância secretary', async () => {
    const agora = Date.now();
    messageRepo.getByLead.mockResolvedValue([
      { direction: 'inbound', text: 'blá blá blá', timestamp: agora - 5_000 },
      { direction: 'inbound', text: 'blá blá blá', timestamp: agora - 3_000 },
      { direction: 'inbound', text: 'blá blá blá', timestamp: agora - 1_000 },
    ]);

    await processor({
      phone: '558591870847',
      instance: 'secretary',
      text: 'blá blá blá',
      isSecretaryInstance: true,
      timestamp: agora,
      remoteJid: '558591870847@s.whatsapp.net',
      messageKey: 'k2',
    } as any);

    expect(sendText).not.toHaveBeenCalled();
    expect(assistenteService.recognize).not.toHaveBeenCalled();
  });

  it('continua respondendo mensagem legítima do dono', async () => {
    assistenteService.recognize.mockResolvedValue({ type: 'unknown', entities: {}, confidence: 0.2 });
    assistenteService.generateConversationalReply.mockResolvedValue('Você tem 2 clientes sem resposta.');
    container.onboardingService.isComplete.mockResolvedValue(true);

    await processor({
      phone: '558591870847',
      instance: 'secretary',
      text: 'quem tá sem resposta?',
      isSecretaryInstance: true,
      timestamp: Date.now(),
      remoteJid: '558591870847@s.whatsapp.net',
      messageKey: 'k3',
    } as any);

    // Fail-open: a guarda nunca pode impedir de atender quem é gente.
    expect(sendText).toHaveBeenCalled();
  });
});

/**
 * FIX-012 — a própria Cleo era cadastrada como cliente (05/12/2026).
 *
 * Quando a Cleo avisa o dono, o WhatsApp entrega em todos os dispositivos e a
 * instância conectada do dono enxerga o número da Cleo como remetente. Isso criou
 * o lead "Cleo - Secretária virtual" (558597914065), que apareceria em `no_reply`
 * como cliente esperando retorno — e a Cleo responderia a própria notificação.
 */
describe('MessageProcessor — a Cleo não é cliente (FIX-012)', () => {
  let processor: ReturnType<typeof createMessageProcessor>;
  let container: any;

  beforeEach(() => {
    vi.clearAllMocks();
    container = buildContainer();
    processor = createMessageProcessor(container, logger);

    sessionRepo.findByInstance.mockResolvedValue({ user_id: 'user-123' });
    userRepo.findById.mockResolvedValue({
      id: 'user-123',
      name: 'Ana Karla',
      phone: '558591870847',
      subscription_status: 'active',
    });
    messageRepo.save.mockResolvedValue(undefined);
  });

  it('não cria lead quando quem manda é o número da Cleo', async () => {
    await processor(jobData({ phone: '558597914065' }));

    expect(leadService.findOrCreate).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  it('ignora variações de formatação do número da Cleo', async () => {
    await processor(jobData({ phone: '+55 85 9791-4065' }));

    expect(leadService.findOrCreate).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  it('ainda processa cliente comum', async () => {
    leadService.findOrCreate.mockResolvedValue({ id: 'lead-cliente', created_at: new Date() });
    messageRepo.getByLead.mockResolvedValue([]);
    container.ruleEngine.evaluate.mockResolvedValue('Olá! Como posso ajudar?');

    await processor(jobData({ phone: '558588241562' }));

    expect(leadService.findOrCreate).toHaveBeenCalled();
  });
});

});
