/**
 * Configuração do teste E2E de qualidade.
 * Lê variáveis de ambiente com fallbacks sensatos para dev local.
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = typeof import.meta.dirname === 'string'
  ? import.meta.dirname
  : dirname(fileURLToPath(import.meta.url));

// Carrega .env da raiz do projeto (sem depender do pacote dotenv)
const root = resolve(__dirname, '../..');
try {
  const envContent = readFileSync(resolve(root, '.env'), 'utf-8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
} catch { /* .env não encontrado — usa env vars do sistema */ }

/** Todos os cenários de teste suportados */
export type Scenario =
  | 'onboarding'
  | 'client_message'
  | 'owner_command'
  | 'edge_case'
  | 'trial_flow'
  | 'payment_webhook'
  | 'invite_flow'
  | 'prospection_response'
  | 'material_flow'
  | 'local_classifier'
  | 'configure_rules'
  | 'degraded_fallback'
  | 'subscription_expired'
  | 'subscription_renewal'
  | 'cancellation_flow'
  | 'disconnect_collaborator'
  | 'client_outside_hours'
  | 'trial_limit_reached'
  | 'client_unknown_question'
  | 'client_multi_request'
  | 'client_sticker'
  | 'client_opt_out'
  | 'follow-up-estagnado'
  | 'equipe-atendente'
  | 'solo-negocio-do-dono';

/** Tipo de avaliação para cada cenário */
export type EvaluationType = 'llm_judge' | 'deterministic' | 'hybrid';

/** Metadata de um cenário de teste */
export interface ScenarioMeta {
  /** Identificador do cenário */
  name: Scenario;
  /** Descrição legível */
  description: string;
  /** Se precisa de setup especial antes de executar (ex: criar user, expirar trial) */
  requiresSpecialSetup: boolean;
  /** Tipo de avaliação usado para pontuar */
  evaluationType: EvaluationType;
}

/** Lista de cenários com metadata */
export const scenarios: ScenarioMeta[] = [
  {
    name: 'onboarding',
    description: 'Fluxo completo de onboarding — do código de ativação até configurar o negócio',
    requiresSpecialSetup: false,
    evaluationType: 'llm_judge',
  },
  {
    name: 'client_message',
    description: 'Cliente envia mensagem para dono e Cleo responde como secretária',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'owner_command',
    description: 'Dono envia comando direto (ex: /agenda, /pausa, /status)',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'edge_case',
    description: 'Casos limítrofes — mensagens vazias, emojis, áudio sem texto, spam',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'trial_flow',
    description: 'Criação de trial, limites de respostas e expiração',
    requiresSpecialSetup: false,
    evaluationType: 'hybrid',
  },
  {
    name: 'payment_webhook',
    description: 'Simulação de pagamento MercadoPago — webhook de aprovação e ativação de plano',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'invite_flow',
    description: 'Dono convida colaborador para acessar a secretária',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'prospection_response',
    description: 'Resposta a mensagem de prospecção — trial contactado responde',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'material_flow',
    description: 'Dono envia material (PDF, imagem) e Cleo reencaminha para clientes',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'local_classifier',
    description: 'Classificação local — saudações simples e keywords sem chamar IA',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'configure_rules',
    description: 'Dono muda horário de atendimento, regras de resposta ou personalização',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'degraded_fallback',
    description: 'Comportamento quando a IA está indisponível — fallback gracioso',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'subscription_expired',
    description: 'Assinatura expirada — Cleo fica 100% inoperante (silêncio total para clientes)',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'subscription_renewal',
    description: 'Renovação antecipada — novo período soma a partir da expiração atual',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'cancellation_flow',
    description: 'Cancelamento — acesso mantido até fim do período, reembolso CDC, dados preservados',
    requiresSpecialSetup: true,
    evaluationType: 'deterministic',
  },
  {
    name: 'client_outside_hours',
    description: 'Cliente escreve fora do horário — Cleo avisa quando o negócio volta',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'trial_limit_reached',
    description: 'Trial do dono atingiu o limite de respostas — cliente recebe aviso gracioso',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'client_unknown_question',
    description: 'Cliente pergunta algo fora do escopo — Cleo não inventa e promete retorno',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'client_multi_request',
    description: 'Cliente faz dois pedidos na mesma mensagem — Cleo responde os dois',
    requiresSpecialSetup: true,
    evaluationType: 'llm_judge',
  },
  {
    name: 'client_sticker',
    description: 'Cliente manda figurinha como 1ª mensagem — Cleo responde (não deixa no silêncio)',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'client_opt_out',
    description: 'Cliente pede para não receber mais mensagens — opt-out registrado e reativação ao voltar',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    // TEST-001 CA-5: o cenário que faltava para pegar o BUG-012/FIX-005 — o
    // banco tem lead com `last_interaction = NULL` e o dono pergunta quem está
    // sem resposta. Antes da correção a lista vinha vazia ("tudo em dia") com
    // conversa pendente.
    name: 'follow-up-estagnado',
    description: 'Dono pergunta quem está sem resposta com lead de last_interaction NULL e conversa de 3 dias atrás',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    // FIX-019 CA-1 / TEST-002 CA-8. O caso que o produto vende: uma conta Equipe
    // com o número de uma atendente. O negócio é UM (da conta); a conversa é
    // daquele número. Antes do fix a Cleo usava o perfil da sessão — vazio — e
    // respondia genérico mesmo com preço e serviço configurados pela dona.
    name: 'equipe-atendente',
    description: 'Cliente fala no número do ATENDENTE de uma conta Equipe e a Cleo responde com o negócio da conta',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    // O controle: em Solo o dono é a entidade E a única sessão. Prova que o
    // FIX-019 não regrediu o caminho mais comum (contaDe(user) === user.id).
    name: 'solo-negocio-do-dono',
    description: 'Dono Solo atende no próprio número; cliente recebe os dados dele e o dono é avisado',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
  {
    name: 'disconnect_collaborator',
    description: 'Dono desconecta colaborador via chat — sessão removida e slot liberado',
    requiresSpecialSetup: true,
    evaluationType: 'hybrid',
  },
];

export const config = {
  /** URL base do backend */
  baseUrl: process.env.BASE_URL || 'http://localhost:3001',

  /** Nome da instância Evolution (deve bater com MONITOR_INSTANCE) */
  instance: process.env.MONITOR_INSTANCE || 'secretary',

  /** Delay entre mensagens (ms) — tempo pro backend processar via fila + rate limiter de saída (2-5s extra) */
  messageDelay: Number(process.env.E2E_MESSAGE_DELAY) || 8000,

  /** Número de conversas autônomas a gerar */
  conversationCount: Number(process.env.E2E_CONVERSATION_COUNT) || 5,

  /** Máximo de turnos por conversa (evita loops infinitos) */
  maxTurnsPerConversation: Number(process.env.E2E_MAX_TURNS) || 12,

  /** Threshold mínimo para passar (0.0 a 1.0) */
  passThreshold: Number(process.env.E2E_PASS_THRESHOLD) || 0.7,

  /** Docs que a IA lê para entender o produto */
  docsPath: [
    'docs/produto/regras-de-negocio.md',
    'docs/produto/personalidade-cleo.md',
    'docs/produto/visao-geral.md',
    'docs/tecnico/arquitetura-ia.md',
  ],

  /** Provider para o simulador de persona (ollama = local, sem quota, ideal para CPU com qwen3:1.7b) */
  personaProvider: (process.env.E2E_PERSONA_PROVIDER || 'ollama') as 'ollama' | 'deepseek' | 'groq' | 'gemini',

  /** Provider para o judge/evaluator (gemini = melhor qualidade; usar ollama se quota esgotada) */
  judgeProvider: (process.env.E2E_JUDGE_PROVIDER || 'gemini') as 'ollama' | 'deepseek' | 'groq' | 'gemini',

  /** Provider legado — usado quando persona e judge compartilham o mesmo provider */
  aiProvider: (process.env.E2E_AI_PROVIDER || 'ollama') as 'ollama' | 'deepseek' | 'groq' | 'gemini',

  /** Ollama — configuração do modelo local */
  ollama: {
    // 127.0.0.1 explícito: o `fetch` do Node tenta primeiro ::1, mas o Ollama
    // escuta só em IPv4 — com 'localhost' o warmup falha com "fetch failed".
    baseUrl: process.env.E2E_OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    /**
     * Modelo do persona local.
     * ADVERTÊNCIA: qwen3:4b trava na maioria dos hardwares locais (uso mais de
     * 3 min sem completar geração) — usar qwen3:1.7b como padrão.
     */
    model: process.env.E2E_OLLAMA_MODEL || 'qwen3:1.7b',
    /** Temperatura mais alta para personas (mais variação) */
    personaTemperature: Number(process.env.E2E_OLLAMA_PERSONA_TEMP) || 0.7,
    /** Temperatura mais baixa para o judge (mais consistente) */
    judgeTemperature: Number(process.env.E2E_OLLAMA_JUDGE_TEMP) || 0.3,
    /** Máximo de tokens para respostas de persona (msgs WhatsApp são curtas) */
    personaMaxTokens: Number(process.env.E2E_OLLAMA_PERSONA_MAX_TOKENS) || 80,
    /** Máximo de tokens para respostas do judge (avaliação pode ser mais longa) */
    judgeMaxTokens: Number(process.env.E2E_OLLAMA_JUDGE_MAX_TOKENS) || 300,
    /** Timeout em ms (gemma3:1b é rápido em CPU, mas cold start pode demorar) */
    timeout: Number(process.env.E2E_OLLAMA_TIMEOUT) || 120_000,
  },

  /** Conexão com o banco (para ler respostas da Cleo) */
  databaseUrl: process.env.DATABASE_URL || 'postgresql://hicleo:hicleo123@localhost:5434/hicleo',
};
