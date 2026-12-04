import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do BUG-006 (02/12/2026): cartão falhava com `processing_error`
 * porque o Device ID do Mercado Pago nunca era enviado no header
 * `X-meli-session-id`. PIX passava (não passa por antifraude); cartão não.
 *
 * Doc oficial: "an installed frontend SDK is not evidence that the backend
 * forwarded the Device ID".
 */

const createOrder = vi.fn();

vi.mock('mercadopago', () => ({
  MercadoPagoConfig: vi.fn(),
  Order: vi.fn().mockImplementation(() => ({ create: createOrder, get: vi.fn() })),
}));

import { MercadoPagoAdapter } from './mercadopago.adapter.js';

const baseParams = {
  amount: '89.90',
  paymentMethod: { id: 'visa', type: 'credit_card', token: 'tok-1', installments: 1 },
  payerEmail: 'cliente@exemplo.com',
  payerFirstName: 'Ana',
  payerIdentification: { type: 'CPF', number: '06618943396' },
  externalReference: 'hicleo_test',
  idempotencyKey: 'idem-1',
};

describe('MercadoPagoAdapter.createOrder — Device ID (X-meli-session-id)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    createOrder.mockResolvedValue({
      id: 'ORD-1',
      status: 'processed',
      status_detail: 'accredited',
      transactions: { payments: [{ id: 'PAY-1', payment_method: { qr_code: 'qr' } }] },
    });
  });

  it('envia X-meli-session-id quando o deviceId é informado', async () => {
    const adapter = new MercadoPagoAdapter('APP_USR-test');
    await adapter.createOrder({ ...baseParams, deviceId: 'device-abc-123' });

    const arg = createOrder.mock.calls[0][0];
    expect(arg.requestOptions.customHeaders).toEqual({ 'X-meli-session-id': 'device-abc-123' });
  });

  it('omite o header quando não há deviceId (não quebra o PIX)', async () => {
    const adapter = new MercadoPagoAdapter('APP_USR-test');
    await adapter.createOrder({ ...baseParams });

    const arg = createOrder.mock.calls[0][0];
    expect(arg.requestOptions.customHeaders).toBeUndefined();
  });

  it('mantém o idempotencyKey nos dois casos', async () => {
    const adapter = new MercadoPagoAdapter('APP_USR-test');
    await adapter.createOrder({ ...baseParams, deviceId: 'd-1' });

    expect(createOrder.mock.calls[0][0].requestOptions.idempotencyKey).toBe('idem-1');
  });

  it('envia o CPF do titular em payer.identification', async () => {
    const adapter = new MercadoPagoAdapter('APP_USR-test');
    await adapter.createOrder({ ...baseParams, deviceId: 'd-1' });

    const body = createOrder.mock.calls[0][0].body;
    expect(body.payer.identification).toEqual({ type: 'CPF', number: '06618943396' });
    expect(body.payer.email).toBe('cliente@exemplo.com');
  });

  it('não altera o payload de cartão (type/id/token/installments)', async () => {
    const adapter = new MercadoPagoAdapter('APP_USR-test');
    await adapter.createOrder({ ...baseParams, deviceId: 'd-1' });

    const pm = createOrder.mock.calls[0][0].body.transactions.payments[0].payment_method;
    expect(pm).toMatchObject({ id: 'visa', type: 'credit_card', token: 'tok-1', installments: 1 });
  });
});
