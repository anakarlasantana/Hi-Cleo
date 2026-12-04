export type PaymentStatus = 'pending' | 'processed' | 'rejected' | 'cancelled' | 'refunded';

export interface PaymentRecord {
  id: string;
  external_order_id: string;
  external_payment_id?: string;
  user_email: string;
  plan_name: string;
  billing_period: 'monthly' | 'yearly';
  payment_method: 'pix' | 'credit_card';
  installments: number;
  amount_cents: number;
  status: PaymentStatus;
  pix_qr_code?: string;
  pix_qr_code_base64?: string;
  activation_code_id?: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentRepository {
  create(record: Omit<PaymentRecord, 'id' | 'created_at' | 'updated_at'>): Promise<PaymentRecord>;
  findByExternalOrderId(orderId: string): Promise<PaymentRecord | null>;
  updateStatus(id: string, status: PaymentStatus, externalPaymentId?: string): Promise<void>;
  linkActivationCode(id: string, activationCodeId: string): Promise<void>;
}

export interface MercadoPagoPort {
  createOrder(params: CreateOrderParams): Promise<OrderResult>;
  getOrder(orderId: string): Promise<OrderDetails>;
  validateWebhookSignature(xSignature: string, xRequestId: string, dataId: string, secret: string): boolean;
}

export interface CreateOrderParams {
  amount: string;
  paymentMethod: { id: string; type: string; token?: string; installments?: number };
  payerEmail: string;
  payerFirstName?: string;
  payerIdentification?: { type: string; number: string };
  externalReference: string;
  idempotencyKey: string;
  description?: string;
  /**
   * Device ID (fingerprint do dispositivo) — header `X-meli-session-id`.
   *
   * POR QUE é obrigatório para cartão: o antifraude do Mercado Pago avalia o
   * dispositivo que originou a cobrança. Sem ele, PIX passa (é transferência
   * bancária, não passa por análise de risco) mas CARTÃO falha com
   * `processing_error` — que não aparece na tabela de recusas de cartão
   * (bad_filled_card_data, high_risk, rejected_by_issuer...) porque não é
   * recusa do emissor: é falha na avaliação antifraude.
   *
   * Doc oficial: "confirm that the Device ID is present in the request sent to
   * the API, not only that the SDK or security script is installed. An installed
   * frontend SDK is not evidence that the backend forwarded the Device ID."
   */
  deviceId?: string;
}

export interface OrderResult {
  orderId: string;
  status: string;
  statusDetail: string;
  pixQrCode?: string;
  pixQrCodeBase64?: string;
  paymentId?: string;
}

export interface OrderDetails {
  id: string;
  status: string;
  statusDetail: string;
  externalReference: string;
  totalAmount: string;
  payments: Array<{ id: string; status: string; statusDetail: string; amount: string }>;
}
