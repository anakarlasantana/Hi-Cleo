/**
 * Telefone da Cleo exposto na UI.
 *
 * POR QUE existe: até 04/12/2026 o número estava hardcoded em 4 arquivos
 * (`(48) 99999-9999`, `5548999999999`, `5511999999999`). A tela de ativação
 * exibia o número falso enquanto o link do WhatsApp usava o env — dois valores
 * diferentes na mesma tela.
 *
 * Sem env configurada devolvemos `null` (e a UI esconde o bloco) em vez de
 * mostrar um número que não existe.
 */
export function secretaryPhone(): string | null {
  const raw = (process.env.NEXT_PUBLIC_SECRETARY_PHONE || "").replace(/\D/g, "")
  return raw.length >= 10 ? raw : null
}

/**
 * Formata para exibição: 558597914065 -> "(85) 97914-0658".
 * Devolve null quando não há número válido, para a UI poder omitir o bloco.
 */
export function secretaryPhoneDisplay(): string | null {
  const raw = secretaryPhone()
  if (!raw) return null

  // Remove DDI 55 quando presente (13 ou 12 dígitos)
  const semDdi = raw.length > 11 ? raw.slice(2) : raw
  const ddd = semDdi.slice(0, 2)
  const resto = semDdi.slice(2)

  if (resto.length === 9) return `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}`
  if (resto.length === 8) return `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`
  return `(${ddd}) ${resto}`
}

/** Link do WhatsApp para falar com a Cleo. */
export function secretaryWhatsAppLink(text = "Preciso de ajuda"): string | null {
  const phone = secretaryPhone()
  if (!phone) return null
  const comDdi = phone.startsWith("55") ? phone : `55${phone}`
  return `https://wa.me/${comDdi}?text=${encodeURIComponent(text)}`
}
