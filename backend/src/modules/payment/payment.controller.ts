import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { container } from '../../container.js';
import { env } from '../../shared/config/env.js';
import { calculatePrice, type PlanName, type BillingPeriod } from './price-calculator.js';

export const paymentRouter = Router();

const createPaymentSchema = z.object({
  planName: z.enum(['solo', 'equipe', 'empresa']),
  billingPeriod: z.enum(['monthly', 'yearly']),
  email: z.string().email('E-mail inválido'),
  name: z.string().min(1).optional(),
  method: z.enum(['pix', 'credit_card']),
  cardToken: z.string().min(1).optional(),
  cardBrand: z.string().min(1).optional(),
  installments: z.number().int().min(1).max(12).optional(),
  cpf: z.string().min(11).max(11).optional(),
});

/**
 * Busca preço base do plano no banco e calcula com juros/parcelamento.
 */
async function getPriceFromDatabase(planName: string, billingPeriod: BillingPeriod, method: 'pix' | 'credit_card', installments: number) {
  const plan = await container.planRepo.getPlanLimit(planName);
  if (!plan) throw new Error(`Plano "${planName}" não encontrado`);

  const basePrice = billingPeriod === 'monthly' ? plan.price_monthly : plan.price_yearly_total;

  return calculatePrice({
    basePrice,
    monthlyPrice: plan.price_monthly,
    billingPeriod,
    paymentMethod: method,
    installments,
  });
}

// POST /payments — cria pagamento (PIX ou cartão)
paymentRouter.post('/', async (req: Request, res: Response) => {
  // Pausa do serviço (FEAT-001): com a flag ligada o site fica como vitrine —
  // os planos continuam visíveis, mas não se cria cobrança. `GET /price` e
  // `GET /:orderId/status` seguem abertos para a página renderizar e para
  // consultar um pagamento já existente.
  if (env.SERVICO_PAUSADO) {
    res.status(503).json({
      code: 'servico_pausado',
      error: 'As vendas estão temporariamente pausadas. Voltamos em breve.',
    });
    return;
  }

  try {
    const parsed = createPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados inválidos', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { planName, billingPeriod, email, name, method, cardToken, cardBrand, installments, cpf } = parsed.data;

    if (method === 'credit_card' && (!cardToken || !cardBrand)) {
      res.status(400).json({ error: 'Cartão requer: cardToken, cardBrand' });
      return;
    }

    // Device ID vem do navegador (header próprio). O antifraude do MP exige
    // este valor para cobrar cartão — sem ele o cartão falha com
    // `processing_error` enquanto o PIX continua funcionando.
    const deviceId = (req.headers['x-meli-session-id'] as string | undefined)?.trim() || undefined;
    if (method === 'credit_card' && !deviceId) {
      container.logger.warn({ email }, 'cartão sem X-meli-session-id — alto risco de processing_error');
    }

    const result = await container.paymentService.createPayment({
      planName: planName as PlanName, billingPeriod, email, name, method, cardToken, cardBrand, installments, cpf, deviceId,
    });

    res.status(201).json(result);
  } catch (error: any) {
    const mpError = error?.response?.data || error?.cause || error;
    console.error('[Payment] Erro detalhado:', JSON.stringify(mpError));
    container.logger.error({ err: error }, 'Erro ao criar pagamento');

    const { status, message } = traduzirErroMercadoPago(mpError);
    res.status(status).json({ error: message });
  }
});

/**
 * Traduz o erro do Mercado Pago em HTTP + mensagem acionável.
 *
 * POR QUE existe: até 02/12 todo erro do MP virava `500 "Erro ao processar.
 * Tente novamente"`. Mas cartão recusado é uma RESPOSTA VÁLIDA do MP, não falha
 * nossa — e "tente novamente" faz o cliente retentar com o mesmo cartão que não
 * vai passar. Cada motivo tem uma ação diferente para o cliente tomar.
 */
function traduzirErroMercadoPago(mpError: any): { status: number; message: string } {
  const raw = JSON.stringify(mpError || '');
  const cause = Array.isArray(mpError?.errors) ? mpError.errors[0] : mpError;
  const code = String(cause?.code || cause?.status || '');

  // Cartão recusado pelo emissor / análise de risco
  if (/processing_error|rejected_by_issuer|card_disabled|insufficient_amount|high_risk/i.test(raw)) {
    return {
      status: 400,
      message: 'Pagamento recusado pelo banco. Verifique o limite e os dados do cartão, ou use outro cartão / PIX.',
    };
  }
  // BIN inexistente na conta (ex.: cartão de teste em produção)
  if (/bin_not_found|10105/i.test(raw)) {
    return { status: 400, message: 'Cartão não aceito. Verifique o número ou use outro cartão / PIX.' };
  }
  // Token de cartão inválido/expirado (o MP só aceita uma vez)
  if (/invalid_card_token|invalid_token/i.test(raw)) {
    return { status: 400, message: 'Não foi possível validar o cartão. Recarregue a página e tente novamente.' };
  }
  // Dados do cartão
  if (/bad_filled_card_data|invalid_transaction_amount/i.test(raw)) {
    return { status: 400, message: 'Confira os dados do cartão: número, validade, CVV e nome do titular.' };
  }
  // Erro de validação do próprio payload (ex.: token curto/inválido, campo fora do formato)
  if (/property_value|invalid value for property|validation_error/i.test(raw)) {
    return {
      status: 400,
      message: 'Não foi possível validar os dados do cartão. Recarregue a página e tente novamente.',
    };
  }
  // Conta do vendedor sem habilitação para cartão
  if (/immediate_payment|address_pending|excludes_by_rule|10113/i.test(raw)) {
    return {
      status: 400,
      message: 'Pagamento com cartão indisponível no momento. Use PIX para concluir sua assinatura.',
    };
  }
  // Erro do nosso lado (banco, código) ou indisponibilidade
  if (code === '500' || code === '503' || /ECONN|timeout/i.test(raw)) {
    return { status: 502, message: 'O meio de pagamento está indisponível. Tente novamente em instantes ou use PIX.' };
  }
  return { status: 500, message: 'Erro ao processar o pagamento. Já fomos notificados — tente novamente em instantes.' };
}

// GET /payments/price — calcula preço sem criar pagamento (busca do banco)
paymentRouter.get('/price', async (req: Request, res: Response) => {
  try {
    const planName = req.query.planName as string;
    const billingPeriod = req.query.billingPeriod as BillingPeriod;
    const method = (req.query.method as 'pix' | 'credit_card') || 'pix';
    const installments = parseInt(String(req.query.installments)) || 1;

    if (!planName || !billingPeriod) {
      res.status(400).json({ error: 'Query params obrigatórios: planName, billingPeriod' });
      return;
    }

    const price = await getPriceFromDatabase(planName, billingPeriod, method, installments);
    res.json(price);
  } catch (error: any) {
    container.logger.error({ err: error }, 'Erro ao calcular preço');
    res.status(500).json({ error: 'Erro ao calcular preço. Tente novamente.' });
  }
});

// GET /payments/:orderId/status — consulta status
paymentRouter.get('/:orderId/status', async (req: Request, res: Response) => {
  try {
    const result = await container.paymentService.getStatus(req.params.orderId as string);
    if (!result) { res.status(404).json({ error: 'Pagamento não encontrado' }); return; }
    res.json(result);
  } catch (error: any) {
    container.logger.error({ err: error }, 'Erro ao consultar status');
    res.status(500).json({ error: 'Erro ao consultar status. Tente novamente.' });
  }
});
