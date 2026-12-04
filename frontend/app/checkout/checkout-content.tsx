"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2, PauseCircle } from "lucide-react"
import { type Plan, type PlanKey } from "./constants"
import { type CardFormData } from "./schema"
import { CheckoutHeader } from "./checkout-header"
import { CheckoutSummary } from "./checkout-summary"
import { PaymentForm } from "./payment-form"
import { PixModal } from "./pix-modal"
import { generateCardToken, ensureDeviceIdScript } from "@/lib/mercadopago"
import { formatCentsToBRL } from "@/lib/formatters"
import { ApiError } from "@/lib/api-client"
import { toast } from "@/hooks/use-toast"
import { OnboardingProgress } from "@/components/layout/onboarding-progress"
import {
  createPixPayment,
  createCardPayment,
  fetchPaymentStatus,
} from "@/services/payment.service"
import { fetchAvailablePlans } from "@/services/plans.service"

/**
 * DEPLOY-008: marcador gravado por `scripts/trocar-mp.sh`.
 *
 * Não dá para inferir pelo prefixo da Public Key — uma aplicação de TESTE também
 * emite `APP_USR-`. É build-time, igual à própria Public Key.
 */
const IS_SANDBOX_MP = (process.env.NEXT_PUBLIC_MP_AMBIENTE || "production") === "sandbox"

export function CheckoutContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [plans, setPlans] = useState<Record<string, Plan>>({})
  const [isLoadingPlans, setIsLoadingPlans] = useState(true)
  /** FEAT-001: serviço pausado → checkout vira vitrine (planos visíveis, sem cobrança). */
  const [isServicoPausado, setIsServicoPausado] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState<PlanKey>(
    searchParams.get("plan") || "solo"
  )
  const [isYearly, setIsYearly] = useState(searchParams.get("billing") === "yearly")
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "card">("pix")
  const [selectedInstallments, setSelectedInstallments] = useState(1)
  const [detectedCardBrand, setDetectedCardBrand] = useState<string>("visa")
  const [cardBin, setCardBin] = useState<string>("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [showPixModal, setShowPixModal] = useState(false)
  const [pixConfirmed, setPixConfirmed] = useState(false)
  const [pixData, setPixData] = useState<{ qrCode: string; qrCodeBase64: string; orderId: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Buscar planos da API
  useEffect(() => {
    // Carrega o script de Device ID do MP assim que o checkout monta: o cartão
    // depende dele (o PIX não). Fazer cedo evita esperar no clique de pagar.
    ensureDeviceIdScript()

    fetchAvailablePlans()
      .then(({ plans: plansMap, servicoPausado }) => {
        setPlans(plansMap)
        setIsServicoPausado(servicoPausado)
        if (!plansMap[selectedPlan] && Object.keys(plansMap).length > 0) {
          setSelectedPlan(Object.keys(plansMap)[0])
        }
      })
      .catch(() => setError("Erro ao carregar planos. Tente recarregar a página."))
      .finally(() => setIsLoadingPlans(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const plan = plans[selectedPlan]

  // Polling de status do PIX
  const pollPaymentStatus = useCallback(async (orderId: string) => {
    const interval = setInterval(async () => {
      try {
        const statusData = await fetchPaymentStatus(orderId)
        if (statusData.status === "processed") {
          clearInterval(interval)
          setPixConfirmed(true)
          if (statusData.isRenewal) {
            setTimeout(() => router.push("/"), 2000)
          } else {
            const redirectUrl = statusData.activationCode
              ? `/ativacao?code=${statusData.activationCode}`
              : `/ativacao`
            setTimeout(() => router.push(redirectUrl), 2000)
          }
        }
      } catch { /* continua polling */ }
    }, 3000)
    return () => clearInterval(interval)
  }, [router])

  useEffect(() => {
    if (pixData?.orderId && showPixModal && !pixConfirmed) {
      const cleanup = pollPaymentStatus(pixData.orderId)
      return () => { cleanup.then(stopPolling => stopPolling?.()) }
    }
  }, [pixData, showPixModal, pixConfirmed, pollPaymentStatus])

  const handlePaymentSubmit = async (formData: CardFormData) => {
    setIsProcessing(true)
    setError(null)

    const billingPeriod = isYearly ? "yearly" : "monthly"

    try {
      if (paymentMethod === "pix") {
        const paymentData = await createPixPayment({
          planName: selectedPlan,
          billingPeriod,
          email: formData.email,
          name: formData.name,
        })

        if (!paymentData.qrCode && !paymentData.qrCodeBase64) {
          throw new Error("Não foi possível gerar o QR Code PIX. Tente novamente em alguns segundos.")
        }

        setPixData({ qrCode: paymentData.qrCode, qrCodeBase64: paymentData.qrCodeBase64, orderId: paymentData.orderId })
        setShowPixModal(true)
      } else {
        const cardToken = await generateCardToken({
          cardholderName: formData.cardName || formData.name,
          identificationType: "CPF",
          identificationNumber: formData.cpf?.replace(/\D/g, "") || "",
        })

        if (!cardToken) {
          throw new Error("Verifique os dados do cartão: número, validade (MM/AA) e CVV devem ser válidos.")
        }

        const paymentData = await createCardPayment({
          planName: selectedPlan,
          billingPeriod,
          email: formData.email,
          name: formData.name,
          cardToken,
          cardBrand: detectedCardBrand,
          installments: selectedInstallments,
          cpf: formData.cpf?.replace(/\D/g, "") || "",
        })

        if (paymentData.status === "processed") {
          if (paymentData.isRenewal) {
            // Renovação: não precisa de ativação, tudo continua funcionando
            toast({
              title: "Renovação confirmada!",
              description: "Sua assinatura foi renovada com sucesso. Tudo continua funcionando normalmente.",
            })
            // Redirecionar para a landing ou mostrar sucesso
            setTimeout(() => router.push("/"), 2000)
          } else {
            const redirectUrl = paymentData.activationCode
              ? `/ativacao?code=${paymentData.activationCode}`
              : `/ativacao`
            router.push(redirectUrl)
          }
        } else {
          const rejectionMessage = "Pagamento não aprovado. Tente outro cartão ou método de pagamento."
          setError(rejectionMessage)
          toast({
            variant: "destructive",
            title: "Cartão recusado",
            description: rejectionMessage,
          })
        }
      }
    } catch (submitError: any) {
      setError(submitError.message || "Erro ao processar pagamento")

      // Toast para erros de rede e temporários
      if (submitError instanceof ApiError) {
        if (submitError.statusCode === 0) {
          toast({
            variant: "destructive",
            title: "Sem conexão",
            description: "Verifique sua internet e tente novamente.",
          })
        } else if (submitError.statusCode >= 500) {
          toast({
            variant: "destructive",
            title: "Erro temporário",
            description: "Nosso servidor está instável. Tente novamente em alguns segundos.",
          })
        } else {
          toast({
            variant: "destructive",
            title: "Erro no pagamento",
            description: submitError.message,
          })
        }
      } else {
        toast({
          variant: "destructive",
          title: "Erro no pagamento",
          description: submitError.message || "Tente novamente.",
        })
      }
    } finally {
      setIsProcessing(false)
    }
  }

  const pixDisplayAmount = plan
    ? (isYearly ? formatCentsToBRL(plan.yearlyTotal) : formatCentsToBRL(plan.priceMonthly))
    : "0,00"

  if (isLoadingPlans) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      <div className="absolute top-1/4 -right-32 w-64 h-64 bg-primary/5 rounded-full blur-[100px]" />
      <div className="absolute bottom-1/4 -left-32 w-64 h-64 bg-primary/5 rounded-full blur-[100px]" />

      <CheckoutHeader />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 relative z-10 flex flex-col items-center">
        <OnboardingProgress currentStep="pagamento" />

        {error && (
          <div className="max-w-2xl w-full mb-6 bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-center">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/*
          FEAT-001 — pausa do serviço: o site fica como vitrine. Os planos
          continuam visíveis (CheckoutSummary abaixo) mas o formulário de
          pagamento não é renderizado e o backend também recusa a cobrança (503).
          Mostrar os dois lados evita a tela "quebrada": se o usuário insistir
          por outro caminho, o backend barra.
        */}
        {isServicoPausado && (
          <div className="max-w-2xl w-full mb-6 rounded-xl border border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-5 text-center">
            <PauseCircle className="w-8 h-8 mx-auto mb-2 text-amber-600 dark:text-amber-400" />
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Vendas temporariamente pausadas
            </p>
            <p className="text-sm text-amber-800/90 dark:text-amber-200/80 mt-1">
              Estamos ajustando o serviço e voltamos em breve. Os planos abaixo
              continuam disponíveis para consulta.
            </p>
          </div>
        )}

        {/*
          DEPLOY-008 CA-3 — aviso de ambiente de teste.
          A chave de uma aplicação de TESTE também pode ter prefixo APP_USR-,
          então o único sinal confiável é o marcador que o `scripts/trocar-mp.sh`
          grava no .env no momento da troca. É build-time: trocar de ambiente já
          exige rebuild do frontend (a Public Key é build-time também).
          Sem este aviso, alguém testa em sandbox e conclui que "o cartão não
          funciona em produção" — foi o BUG-001.
        */}
        {IS_SANDBOX_MP && (
          <div className="max-w-2xl w-full mb-6 rounded-xl border-2 border-rose-400 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-500/10 p-4 text-center">
            <p className="font-bold text-rose-700 dark:text-rose-300">
              AMBIENTE DE TESTE — nenhum pagamento real será processado
            </p>
            <p className="text-sm text-rose-700/90 dark:text-rose-300/80 mt-1">
              Use apenas cartões de teste (titular <strong>APRO</strong> ou{" "}
              <strong>OTHE</strong>) e e-mail <strong>@testuser.com</strong>.
              Para voltar a vender: <code className="font-mono">bash scripts/trocar-mp.sh production</code>.
            </p>
          </div>
        )}

        <div className="w-full grid lg:grid-cols-5 gap-8 lg:gap-12">
          <div className="lg:col-span-3">
            {isServicoPausado ? (
              <div className="bg-card border border-border rounded-2xl p-8 h-full flex flex-col items-center justify-center text-center">
                <PauseCircle className="w-10 h-10 mb-3 text-muted-foreground" />
                <p className="font-semibold text-foreground mb-1">Checkout indisponível</p>
                <p className="text-sm text-muted-foreground max-w-sm">
                  Não é possível concluir uma compra agora. Se você já pagou,
                  guarde o código de ativação — ele continua válido e será
                  atendido assim que voltarmos.
                </p>
              </div>
            ) : (
              <PaymentForm
                paymentMethod={paymentMethod}
                isProcessing={isProcessing}
                selectedInstallments={selectedInstallments}
                planName={selectedPlan}
                billingPeriod={isYearly ? "yearly" : "monthly"}
                cardBin={cardBin}
                amount={plan ? (isYearly ? plan.yearlyTotal / 100 : plan.priceMonthly / 100) : 0}
                onMethodChange={setPaymentMethod}
                onInstallmentsChange={setSelectedInstallments}
                onCardBrandDetected={setDetectedCardBrand}
                onCardBinChange={setCardBin}
                onSubmit={handlePaymentSubmit}
              />
            )}
          </div>
          <div className="lg:col-span-2">
            <CheckoutSummary
              plans={plans}
              selectedPlan={selectedPlan}
              isYearly={isYearly}
              onSelectPlan={setSelectedPlan}
              onToggleYearly={() => { setIsYearly(!isYearly); setSelectedInstallments(1) }}
            />
          </div>
        </div>
      </main>

      {showPixModal && pixData && (
        <PixModal
          qrCode={pixData.qrCode}
          qrCodeBase64={pixData.qrCodeBase64}
          amount={pixDisplayAmount}
          isYearly={isYearly}
          confirmed={pixConfirmed}
          onClose={() => setShowPixModal(false)}
        />
      )}
    </div>
  )
}
