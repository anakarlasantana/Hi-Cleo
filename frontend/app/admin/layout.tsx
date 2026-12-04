import type { Metadata } from "next"

/**
 * Área administrativa (DEPLOY-007).
 *
 * `noindex` aqui é obrigatório: a página carrega o QR de pareamento da Cleo em
 * `?token=`. Indexar a URL significaria publicar um link com o token no histórico
 * do buscador.
 */
export const metadata: Metadata = {
  title: "Admin — Hi Cleo",
  robots: { index: false, follow: false, nocache: true },
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children
}
