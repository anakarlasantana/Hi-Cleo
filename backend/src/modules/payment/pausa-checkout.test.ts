import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

/**
 * FEAT-001 — durante a pausa o site vira vitrine: `POST /api/payments` recusa
 * a cobrança (503), mas o **webhook do Mercado Pago continua ativo**.
 *
 * Por que o webhook não pode ser pausado junto: um PIX gerado segundos antes da
 * pausa pode ser pago na janela. Recusar o webhook significaria dinheiro no
 * extrato e nenhuma conta ativada — pior que o acesso esperar.
 */

const envState = vi.hoisted(() => ({ SERVICO_PAUSADO: false }));

vi.mock('../../container.js', () => ({
  container: {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    planRepo: { getPlanLimit: vi.fn().mockResolvedValue(null) },
    paymentService: {
      createPixPayment: vi.fn().mockResolvedValue({ orderId: 'ORD1', qrCode: 'x' }),
      createCardPayment: vi.fn().mockResolvedValue({ orderId: 'ORD1', status: 'approved' }),
      getStatus: vi.fn(),
      processWebhook: vi.fn().mockResolvedValue(undefined),
      handleApprovedPayment: vi.fn().mockResolvedValue(undefined),
    },
    paymentAdapter: { verifyWebhookSignature: vi.fn().mockReturnValue(true) },
    userRepo: { findByEmail: vi.fn() },
  },
}));

vi.mock('../../shared/config/env.js', () => ({ env: envState }));

import { paymentRouter } from './payment.controller.js';

/** Extrai o handler registrado em um Router do Express (sem supertest no projeto). */
function handlerDe(router: any, method: 'post' | 'get', path: string) {
  const layer = router.stack.find(
    (l: any) => l.route?.path === path && l.route?.methods?.[method],
  );
  if (!layer) throw new Error(`rota ${method.toUpperCase()} ${path} não encontrada`);
  return layer.route.stack[0].handle;
}

function resFake() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res as Response & { status: any; json: any };
}

describe('POST /api/payments — pausa do serviço (FEAT-001 CA-5)', () => {
  beforeEach(() => {
    envState.SERVICO_PAUSADO = false;
  });

  it('responde 503 servico_pausado quando a flag está ligada', async () => {
    envState.SERVICO_PAUSADO = true;
    const req = { body: {} } as Request;
    const res = resFake();

    await handlerDe(paymentRouter, 'post', '/')(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'servico_pausado' }),
    );
  });

  it('não responde 503 quando a flag está desligada', async () => {
    const req = { body: {} } as Request;
    const res = resFake();

    await handlerDe(paymentRouter, 'post', '/')(req, res, vi.fn());

    expect(res.status).not.toHaveBeenCalledWith(503);
  });
});
