import { initMercadoPago, createCardToken, getInstallments, getPaymentMethods } from "@mercadopago/sdk-react"

const MERCADO_PAGO_PUBLIC_KEY = process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY || ""

let initialized = false

export function initializeMercadoPago() {
  if (!initialized && MERCADO_PAGO_PUBLIC_KEY) {
    // Locale pt-BR: o SDK ajusta formatação de parcelas e mensagens.
    initMercadoPago(MERCADO_PAGO_PUBLIC_KEY, { locale: "pt-BR" })
    initialized = true
  }
}

/**
 * Lê o Device ID que o SDK do Mercado Pago grava no `window`.
 *
 * POR QUE isso é obrigatório para cartão: o antifraude do MP avalia o
 * dispositivo de origem. Sem esse valor no header `X-meli-session-id`, o PIX
 * passa (transferência bancária, sem análise de risco) mas o CARTÃO falha com
 * `processing_error` — sintoma que NÃO aparece na tabela de recusas de cartão
 * (bad_filled_card_data, high_risk, rejected_by_issuer...), porque não é recusa
 * do emissor: é falha na avaliação antifraude.
 *
 * Doc oficial: "an installed frontend SDK is not evidence that the backend
 * forwarded the Device ID".
 *
 * O SDK grava o valor em `MP_DEVICE_SESSION_ID`. Se a chave ainda não estiver
 * disponível (script carregando), devolvemos null e o backend registra o aviso.
 */
export function getDeviceId(): string | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as Record<string, unknown>
  const id =
    (w.MP_DEVICE_SESSION_ID as string | undefined) ??
    (w.__MP_DEVICE_SESSION_ID__ as string | undefined) ??
    null
  return typeof id === "string" && id.length > 0 ? id : null
}

/**
 * Garante que o script de Device ID do Mercado Pago esteja na página.
 *
 * POR QUE um script separado: `initMercadoPago` inicializa o SDK para os Core
 * Methods (createCardToken), mas não necessariamente coleta o Device ID. O
 * script `security/deviceid` é o mecanismo documentado para preencher
 * `window.MP_DEVICE_SESSION_ID`, que devolvemos ao backend no header
 * `X-meli-session-id`.
 *
 * Idempotente: injeta uma única vez por sessão de página.
 */
export function ensureDeviceIdScript(): void {
  if (typeof document === "undefined" || !MERCADO_PAGO_PUBLIC_KEY) return
  if (document.getElementById("mp-device-id-script")) return
  if (getDeviceId()) return

  const script = document.createElement("script")
  script.id = "mp-device-id-script"
  script.src = `https://www.mercadopago.com/v1/security/deviceid?publickey=${encodeURIComponent(MERCADO_PAGO_PUBLIC_KEY)}`
  script.async = true
  script.onerror = () => {
    // Não bloqueia o checkout: o PIX continua funcionando sem device id.
    console.warn("[MercadoPago] falha ao carregar o script de Device ID")
  }
  document.head.appendChild(script)
}

/**
 * Espera o Device ID ficar disponível (o script é assíncrono).
 * Retorna null após o timeout — o cartão pode falhar, mas o fluxo não trava.
 */
export async function waitForDeviceId(timeoutMs = 3000): Promise<string | null> {
  ensureDeviceIdScript()
  const imediato = getDeviceId()
  if (imediato) return imediato

  const inicio = Date.now()
  while (Date.now() - inicio < timeoutMs) {
    await new Promise((r) => setTimeout(r, 150))
    const id = getDeviceId()
    if (id) return id
  }
  return null
}

export interface CardTokenParams {
  cardholderName: string
  identificationType: string
  identificationNumber: string
}

/**
 * Gera um token seguro do cartão via SDK do Mercado Pago.
 * Os dados do cartão são capturados pelos Secure Fields (nunca passam pelo nosso backend).
 * Retorna o token ID.
 */
export async function generateCardToken(params: CardTokenParams): Promise<string | null> {
  try {
    const tokenResponse = await createCardToken({
      cardholderName: params.cardholderName,
      identificationType: params.identificationType,
      identificationNumber: params.identificationNumber,
    })
    const response = tokenResponse as any
    return response?.id || null
  } catch (error) {
    console.error("[MercadoPago] Falha ao gerar card token:", error)
    return null
  }
}

/**
 * Detecta a bandeira do cartão (visa, master, elo, etc.) a partir do BIN (6 primeiros dígitos).
 */
export async function detectCardBrand(bin: string): Promise<string | null> {
  try {
    const methods = await getPaymentMethods({ bin })
    const results = methods as any
    // getPaymentMethods retorna array de payment methods compatíveis com o BIN
    if (Array.isArray(results) && results.length > 0) {
      return results[0].id || null
    }
    // Algumas versões retornam { results: [...] }
    if (results?.results && results.results.length > 0) {
      return results.results[0].id || null
    }
    return null
  } catch {
    return null
  }
}

/**
 * Busca parcelas disponíveis para um cartão com base no BIN (6 primeiros dígitos).
 */
export async function fetchAvailableInstallments(bin: string, amount: number) {
  try {
    const installmentOptions = await getInstallments({
      amount: String(amount),
      bin,
      locale: "pt-BR",
    })
    return installmentOptions
  } catch {
    return null
  }
}
