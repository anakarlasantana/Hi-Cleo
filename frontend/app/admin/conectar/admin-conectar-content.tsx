"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { RefreshCw } from "lucide-react"
import { apiRequest, ApiError } from "@/lib/api-client"
import { PageShell } from "@/components/layout/page-shell"
import { Button } from "@/components/ui/button"

/**
 * Conexão da Cleo pela web — DEPLOY-007.
 *
 * Antes isto exigia `ssh -L 8080:<ip-do-container>:8080` + login no Evolution
 * Manager, com a API Key copiada do `.env` certo (o do servidor, não o do
 * notebook). O IP do container muda a cada recriação, então o túnel quebrava
 * sozinho depois de todo deploy.
 *
 * Segurança: o token vai no header `X-Admin-Token` (nunca em query para o
 * backend). Sem token válido a API responde 404 e esta tela mostra "não
 * encontrado" — ela não confirma se a rota existe.
 */

interface EstadoCleo {
  state: "open" | "close" | "connecting"
  numeroEsperado: string
  conectado: boolean
  qrCode: string | null
}

const INTERVALO_MS = 3000

function descricaoDoEstado(state: EstadoCleo["state"]): string {
  switch (state) {
    case "open": return "Conectado"
    case "connecting": return "Aguardando leitura do QR"
    default: return "Desconectado"
  }
}

export function AdminConectarContent() {
  const token = useSearchParams().get("token") || ""

  const [dados, setDados] = useState<EstadoCleo | null>(null)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const parar = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
  }, [])

  const consultar = useCallback(async () => {
    try {
      const r = await apiRequest<EstadoCleo>("/api/admin/conectar/qr", {
        headers: { "X-Admin-Token": token },
      })
      setDados(r)
      setErro(null)
      setNaoEncontrado(false)
      // Conectado: não há mais o que atualizar — parar o polling.
      if (r.conectado) parar()
    } catch (e) {
      if (e instanceof ApiError && e.statusCode === 404) {
        setNaoEncontrado(true)
        parar()
        return
      }
      setErro(e instanceof Error ? e.message : "Erro ao consultar a conexão")
    } finally {
      setCarregando(false)
    }
  }, [token, parar])

  useEffect(() => {
    if (!token) {
      setNaoEncontrado(true)
      setCarregando(false)
      return
    }

    consultar()
    timerRef.current = setInterval(consultar, INTERVALO_MS)
    return parar
  }, [token, consultar, parar])

  if (naoEncontrado) {
    return (
      <PageShell>
        <div className="max-w-md mx-auto py-16 text-center">
          <h1 className="text-2xl font-semibold text-foreground mb-2">Página não encontrada</h1>
          <p className="text-sm text-muted-foreground">
            Verifique o link. Se você é da equipe, o token de acesso expira junto com o
            <span className="font-mono"> ADMIN_TOKEN </span> do servidor.
          </p>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell>
      <div className="max-w-lg mx-auto py-10">
        <h1 className="text-2xl font-semibold text-foreground mb-1">Conexão da Cleo</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Escaneie o QR com o WhatsApp do chip da Cleo ({dados?.numeroEsperado || "—"}).
        </p>

        {erro && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {erro}
          </div>
        )}

        {dados && (
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Estado</p>
                <p className="font-medium text-foreground">{descricaoDoEstado(dados.state)}</p>
              </div>
              <span
                className={
                  "inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full " +
                  (dados.conectado
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/10 text-amber-600 dark:text-amber-400")
                }
              >
                <span className={"w-1.5 h-1.5 rounded-full " + (dados.conectado ? "bg-emerald-500" : "bg-amber-500")} />
                {dados.state}
              </span>
            </div>

            {dados.conectado ? (
              <p className="text-sm text-muted-foreground">
                A Cleo está conectada. Nada a fazer aqui — feche esta página.
              </p>
            ) : dados.qrCode ? (
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- QR vem como data URL base64 */}
                <img
                  src={dados.qrCode}
                  alt="QR Code para conectar o WhatsApp da Cleo"
                  className="w-64 h-64 rounded-xl bg-white p-2"
                />
                <p className="text-xs text-muted-foreground text-center">
                  No WhatsApp: <strong>Aparelhos conectados</strong> →{" "}
                  <strong>Conectar aparelho</strong>. Esta tela atualiza sozinha.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {carregando ? "Gerando QR Code…" : "A Evolution não devolveu um QR. Tente de novo."}
              </p>
            )}

            {!dados.conectado && (
              <Button variant="outline" className="w-full rounded-xl" onClick={() => consultar()}>
                <RefreshCw className="w-4 h-4 mr-2" />
                Gerar novo QR
              </Button>
            )}
          </div>
        )}
      </div>
    </PageShell>
  )
}
