import { defineConfig } from "vitest/config";

/**
 * Runner de testes do FRONTEND.
 *
 * POR QUE existe: até 04/12/2026 o frontend não tinha teste nenhum — o
 * `.harness` só rodava `lint`/`test` no backend. Helpers puros (formatação de
 * telefone, sanitização) ficavam validados apenas por `tsc` + inspeção do
 * bundle, o que não pega regressão de comportamento.
 *
 * Ambiente `node`: os alvos aqui são funções puras (sem DOM). Componentes React
 * exigiriam jsdom/testing-library — dá para adicionar depois, sem trocar isto.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "services/**/*.test.ts", "app/**/*.test.ts"],
    globals: false,
  },
});
