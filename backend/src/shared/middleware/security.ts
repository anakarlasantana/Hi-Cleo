import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';

// --- Helmet: headers de segurança ---
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", ...(env.CORS_ORIGIN?.split(',') || ['*'])],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
  crossOriginEmbedderPolicy: false,
});

// --- CORS: origens permitidas ---
export function buildCorsOptions() {
  const origins = env.CORS_ORIGIN?.split(',').map((o) => o.trim()) || ['*'];

  return {
    origin: origins.length === 1 && origins[0] === '*'
      ? true
      : origins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    // X-Meli-Session-Id: Device ID do Mercado Pago. Sem ele no allowedHeaders o
    // preflight bloqueia a cobrança de cartão no navegador (o PIX não usa o header).
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Meli-Session-Id'],
    credentials: true,
  };
}

// --- Rate Limiting ---

/** Rate limit global para rotas /api/* (browser) */
export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  max: env.RATE_LIMIT_GLOBAL,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas requisições. Aguarde um momento e tente novamente.' },
  keyGenerator: (req: Request) => {
    const forwardedIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim();
    return ipKeyGenerator(forwardedIp || req.ip || 'unknown');
  },
});

/** Rate limit específico para criação de pagamentos */
export const paymentRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.RATE_LIMIT_PAYMENTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Limite de tentativas de pagamento atingido. Aguarde 1 minuto.' },
  keyGenerator: (req: Request) => {
    const forwardedIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim();
    return ipKeyGenerator(forwardedIp || req.ip || 'unknown');
  },
});

/**
 * Rate limit da rota administrativa de conexão (DEPLOY-007, CA-8).
 *
 * Mais apertado que o global (10/min por IP): a rota devolve o QR da Cleo, que é
 * um artefato de pareamento. Sem limite próprio ela vira alvo fácil de varredura
 * de token.
 */
export const adminRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // 404, não 429: a existência da rota não deve ser revelada nem pelo limite.
  message: { error: 'Not found' },
  keyGenerator: (req: Request) => {
    const forwardedIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim();
    return ipKeyGenerator(forwardedIp || req.ip || 'unknown');
  },
});

// --- Validação de origem interna (webhooks Docker) ---

const DOCKER_INTERNAL_PREFIXES = ['172.', '10.', '192.168.', '127.0.0.1', '::1', '::ffff:172.'];

export function validateInternalOrigin(req: Request, res: Response, next: NextFunction): void {
  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
    || req.socket.remoteAddress
    || '';

  const isInternal = DOCKER_INTERNAL_PREFIXES.some((prefix) => clientIp.includes(prefix));

  if (!isInternal && env.NODE_ENV === 'production') {
    res.status(403).json({ error: 'Acesso negado: origem não autorizada' });
    return;
  }

  next();
}
