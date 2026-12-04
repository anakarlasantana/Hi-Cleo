import { env } from './shared/config/env.js';

// Adapters
import { GeminiAdapter } from './modules/ai/adapters/gemini.adapter.js';
import { GroqAdapter } from './modules/ai/adapters/groq.adapter.js';
import { DeepSeekAdapter } from './modules/ai/adapters/deepseek.adapter.js';
import { AiFallbackAdapter } from './modules/ai/adapters/ai-fallback.adapter.js';
import { EvolutionApiAdapter } from './modules/evolution/evolution-api.adapter.js';
import { EvolutionGoAdapter } from './modules/evolution/evolution-go.adapter.js';
import { RateLimitedMessaging } from './shared/rate-limited-messaging.js';
import { DrizzleActivationRepository, DrizzleUserRepository } from './modules/activation/activation.repository.js';
import { DrizzleLeadRepository } from './modules/leads/leads.repository.js';
import { DrizzleMessageRepository } from './modules/messages/messages.repository.js';
import { DrizzleFollowUpRepository } from './modules/follow-up/follow-up.repository.js';
import { DrizzleRuleRepository } from './modules/rules/rules.repository.js';
import { DrizzleOnboardingRepository } from './modules/onboarding/onboarding.repository.js';
import { DrizzleExclusionRepository } from './modules/exclusion/exclusion.repository.js';
import { DrizzleSessionRepository } from './modules/webhooks/webhooks.repository.js';
import { DrizzlePlanRepository } from './modules/plans/plans.repository.js';
import { DrizzleTermsConsentRepository } from './modules/terms/terms.repository.js';
import { DrizzleCancellationRepository } from './modules/cancellation/cancellation.repository.js';
import { DrizzleContactMonitorRepository } from './modules/contact-monitor/contact-monitor.repository.js';
import { DrizzlePaymentRepository } from './modules/payment/payment.repository.js';
import { DrizzleSubscriptionRepository } from './modules/subscription/subscription.repository.js';
import { DrizzleInviteRepository } from './modules/invites/invites.repository.js';

// Trial
import { DrizzleTrialRepository } from './modules/trial/trial.repository.js';
import { TrialService } from './modules/trial/trial.service.js';

// Services
import { ActivationService } from './modules/activation/activation.service.js';
import { LeadService } from './modules/leads/leads.service.js';
import { OnboardingService } from './modules/onboarding/onboarding.service.js';
import { RuleEngine } from './modules/rules/rules.service.js';
import { AssistenteService } from './modules/assistente/assistente.service.js';
import { PlanService } from './modules/plans/plans.service.js';
import { TermsConsentService } from './modules/terms/terms.service.js';
import { CancellationService } from './modules/cancellation/cancellation.service.js';
import { ContactMonitorService } from './modules/contact-monitor/contact-monitor.service.js';
import { PaymentService } from './modules/payment/payment.service.js';
import { SubscriptionService } from './modules/subscription/subscription.service.js';
import { InviteService } from './modules/invites/invites.service.js';
import { AdminService } from './modules/admin/admin.service.js';

// Adapters (Payment)
import { MercadoPagoAdapter } from './modules/payment/mercadopago.adapter.js';

// Logger
import { createLogger } from './shared/logger/logger.js';

// Queue
import { QueueService } from './modules/queue/queue.service.js';
import { MessageWorker } from './modules/queue/queue.worker.js';
import { createMessageProcessor } from './modules/queue/message.processor.js';
import type { QueuePort, WorkerPort, MessageProcessorPort } from './modules/queue/queue.port.js';

// --- Adapters ---

const logger = createLogger();
const providers: { name: string; adapter: any }[] = [];

// 1º DeepSeek (primário — barato, sem rate limit restritivo, bom em PT-BR)
if (env.DEEPSEEK_API_KEY) {
  providers.push({ name: 'DeepSeek', adapter: new DeepSeekAdapter() });
}

// 2º Groq (fallback gratuito, rápido)
if (env.GROQ_API_KEY) {
  providers.push({ name: 'Groq', adapter: new GroqAdapter() });
}

// 3º Gemini (último recurso — rate limit restritivo no free tier)
const gemini = new GeminiAdapter();
providers.push({ name: 'Gemini', adapter: gemini });

const ai = new AiFallbackAdapter(providers, logger, async (message) => {
  if (env.MONITOR_ADMIN_PHONE) {
    try {
      await messaging.sendText({ instance: env.MONITOR_INSTANCE, to: env.MONITOR_ADMIN_PHONE, text: message });
    } catch { /* se messaging também falhou, só loga */ }
  }
}, env.AI_DAILY_CALL_BUDGET);

const messaging = new RateLimitedMessaging(
  env.MESSAGING_PROVIDER === 'evolution-go'
    ? new EvolutionGoAdapter(env.EVOLUTION_API_URL, env.EVOLUTION_API_KEY)
    : new EvolutionApiAdapter(env.EVOLUTION_API_URL, env.EVOLUTION_API_KEY),
  logger,
  {
    maxPerHour: env.WA_RATE_LIMIT_PER_HOUR,
    maxPerDay: env.WA_RATE_LIMIT_PER_DAY,
    minDelayMs: env.WA_MIN_DELAY_MS,
    maxDelayMs: env.WA_MAX_DELAY_MS,
    burstMax: env.WA_BURST_MAX,
    burstCooldownMs: env.WA_BURST_COOLDOWN_MS,
  },
);

// --- Repositories ---

const activationRepo = new DrizzleActivationRepository();
const userRepo = new DrizzleUserRepository();
const leadRepo = new DrizzleLeadRepository();
const messageRepo = new DrizzleMessageRepository();
const followUpRepo = new DrizzleFollowUpRepository();
const ruleRepo = new DrizzleRuleRepository();
const onboardingRepo = new DrizzleOnboardingRepository();
const exclusionRepo = new DrizzleExclusionRepository();
const sessionRepo = new DrizzleSessionRepository();
const planRepo = new DrizzlePlanRepository();
const termsConsentRepo = new DrizzleTermsConsentRepository();
const cancellationRepo = new DrizzleCancellationRepository();
const contactMonitorRepo = new DrizzleContactMonitorRepository();
const paymentRepo = new DrizzlePaymentRepository();
const subscriptionRepo = new DrizzleSubscriptionRepository();
const inviteRepo = new DrizzleInviteRepository();
const trialRepo = new DrizzleTrialRepository();

// --- Services ---

const activationService = new ActivationService(activationRepo, userRepo, onboardingRepo, ai);
const leadService = new LeadService(leadRepo);
const onboardingService = new OnboardingService(onboardingRepo, ruleRepo, ai);
const ruleEngine = new RuleEngine(ruleRepo);
const assistenteService = new AssistenteService(ai);
const planService = new PlanService(planRepo);
const termsConsentService = new TermsConsentService(termsConsentRepo);
const cancellationService = new CancellationService(cancellationRepo);
const contactMonitorService = new ContactMonitorService(contactMonitorRepo);

// Payment & Subscription
const mercadoPagoAdapter = new MercadoPagoAdapter(env.MERCADO_PAGO_ACCESS_TOKEN);
const paymentService = new PaymentService(mercadoPagoAdapter, paymentRepo, planRepo);
const subscriptionService = new SubscriptionService(subscriptionRepo);
const inviteService = new InviteService(inviteRepo, planService, userRepo);
const trialService = new TrialService(trialRepo, userRepo, activationService);

// DEPLOY-007: conexão da Cleo pela web, sem túnel SSH.
const adminService = new AdminService(messaging, logger);

// Configurar dependências do webhook (referência circular resolvida aqui)
paymentService.setWebhookDeps({ subscriptionService, activationService, userRepo, messaging, monitorInstance: env.MONITOR_INSTANCE });

// --- Queue ---

const queueConfig = {
  redisHost: env.REDIS_HOST,
  redisPort: env.REDIS_PORT,
  maxRetries: env.QUEUE_MAX_RETRIES,
  backoffDelays: env.QUEUE_BACKOFF_DELAYS.split(',').map(Number),
};

const queueService: QueuePort = new QueueService(queueConfig, logger);

// Container parcial para o processor (será completado abaixo)
const containerRef: any = {};

const messageProcessor: MessageProcessorPort = createMessageProcessor(containerRef, logger);
const messageWorker: WorkerPort = new MessageWorker(queueConfig, messageProcessor, logger);

// --- Export ---

export const container = {
  logger,
  ai,
  messaging,

  activationRepo,
  userRepo,
  leadRepo,
  messageRepo,
  followUpRepo,
  ruleRepo,
  onboardingRepo,
  exclusionRepo,
  sessionRepo,
  planRepo,
  termsConsentRepo,
  cancellationRepo,
  contactMonitorRepo,
  paymentRepo,
  subscriptionRepo,
  trialRepo,

  activationService,
  leadService,
  onboardingService,
  ruleEngine,
  assistenteService,
  planService,
  termsConsentService,
  cancellationService,
  contactMonitorService,
  paymentService,
  subscriptionService,
  inviteService,
  trialService,
  adminService,
  mercadoPagoAdapter,

  queueService,
  messageProcessor,
  messageWorker,
};

// Preencher referência circular para o processor
Object.assign(containerRef, container);
