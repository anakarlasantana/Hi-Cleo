import { apiRequest } from "@/lib/api-client"
import type { Plan } from "@/app/checkout/constants"

interface PlansApiResponse {
  plans: Array<{
    name: string
    displayName: string
    priceMonthly: number
    priceYearly: number
    yearlyTotal: number
    maxUsers: number
    features: string[]
    highlighted: boolean
  }>
  /** FEAT-001: presente quando o serviço está pausado (checkout em vitrine). */
  servicoPausado?: boolean
}

export interface CatalogoDePlanos {
  plans: Record<string, Plan>
  /** `true` = mostra os planos, mas não inicia cobrança (pausa do serviço). */
  servicoPausado: boolean
}

/**
 * Busca os planos e, junto, o estado de pausa do serviço.
 *
 * O estado vem no mesmo endpoint porque checkout e landing já o consomem — uma
 * chamada extra só para ler um booleano seria desperdício em página de conversão.
 */
export async function fetchAvailablePlans(): Promise<CatalogoDePlanos> {
  const data = await apiRequest<PlansApiResponse>("/api/activation/plans")

  const plansMap: Record<string, Plan> = {}
  for (const plan of data.plans) {
    plansMap[plan.name] = {
      name: plan.name,
      displayName: plan.displayName,
      priceMonthly: plan.priceMonthly,
      priceYearly: plan.priceYearly,
      yearlyTotal: plan.yearlyTotal,
      users: plan.maxUsers === 1 ? "1 usuário" : `Até ${plan.maxUsers} usuários`,
      maxUsers: plan.maxUsers,
      features: plan.features,
      highlighted: plan.highlighted,
    }
  }

  return { plans: plansMap, servicoPausado: data.servicoPausado === true }
}
