import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  secretaryPhone,
  secretaryPhoneDisplay,
  secretaryWhatsAppLink,
} from "./secretary-phone";

/**
 * Regressão do FIX-002 (04/12/2026).
 *
 * A tela /ativacao mostrava "(48) 99999-9999" enquanto o botão do WhatsApp
 * apontava para o número certo: o texto vinha de uma constante hardcoded e o
 * link do env. O mesmo número falso aparecia em info-badges, page-shell,
 * trial-section e na página de Termos (contato do DPO num documento legal).
 *
 * O env é lido no MÓDULO (process.env), então cada teste recarrega o módulo
 * com vi.resetModules() para valer o stub de env atual.
 */
const ENV_KEY = "NEXT_PUBLIC_SECRETARY_PHONE";

async function comEnv(valor: string | undefined) {
  vi.resetModules();
  if (valor === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = valor;
  }
  return await import("./secretary-phone");
}

describe("secretaryPhone — leitura do env", () => {
  const original = process.env[ENV_KEY];

  afterEach(() => {
    if (original === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = original;
  });

  it("devolve só os dígitos", async () => {
    const mod = await comEnv("+55 85 97914-0658");
    expect(mod.secretaryPhone()).toBe("5585979140658");
  });

  it("devolve null quando o env está vazio", async () => {
    const mod = await comEnv("");
    expect(mod.secretaryPhone()).toBeNull();
  });

  it("devolve null quando o env está ausente", async () => {
    const mod = await comEnv(undefined);
    expect(mod.secretaryPhone()).toBeNull();
  });

  it("devolve null quando o número é curto demais (lixo)", async () => {
    const mod = await comEnv("123");
    expect(mod.secretaryPhone()).toBeNull();
  });

  it("aceita o número real de produção", async () => {
    const mod = await comEnv("558597914065");
    expect(mod.secretaryPhone()).toBe("558597914065");
  });
});

describe("secretaryPhoneDisplay — formatação", () => {
  const original = process.env[ENV_KEY];

  afterEach(() => {
    if (original === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = original;
  });

  it("formata celular de 8 dígitos com DDI 55", async () => {
    // 558597914065 = 55 (DDI) + 85 (DDD) + 97914065 (8 dígitos) => (85) 9791-4065
    // É o número real da Cleo.
    const mod = await comEnv("558597914065");
    expect(mod.secretaryPhoneDisplay()).toBe("(85) 9791-4065");
  });

  it("formata fixo de 8 dígitos", async () => {
    const mod = await comEnv("551133224455");
    expect(mod.secretaryPhoneDisplay()).toBe("(11) 3322-4455");
  });

  it("formata sem DDI quando o número tem 11 dígitos", async () => {
    const mod = await comEnv("85979140658");
    expect(mod.secretaryPhoneDisplay()).toBe("(85) 97914-0658");
  });

  it("devolve null sem env — a UI esconde o bloco em vez de mostrar número falso", async () => {
    const mod = await comEnv("");
    expect(mod.secretaryPhoneDisplay()).toBeNull();
  });
});

describe("secretaryWhatsAppLink", () => {
  const original = process.env[ENV_KEY];

  afterEach(() => {
    if (original === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = original;
  });

  it("monta o link com DDI e texto codificado", async () => {
    const mod = await comEnv("558597914065");
    expect(mod.secretaryWhatsAppLink("Preciso de ajuda")).toBe(
      "https://wa.me/558597914065?text=Preciso%20de%20ajuda",
    );
  });

  it("prefixa 55 quando o número não tem DDI", async () => {
    const mod = await comEnv("85979140658");
    expect(mod.secretaryWhatsAppLink("oi")).toBe("https://wa.me/5585979140658?text=oi");
  });

  it("devolve null sem env — nenhum link para número inexistente", async () => {
    const mod = await comEnv("");
    expect(mod.secretaryWhatsAppLink()).toBeNull();
  });

  it("usa 'Preciso de ajuda' como texto padrão", async () => {
    const mod = await comEnv("558597914065");
    expect(mod.secretaryWhatsAppLink()).toContain("Preciso%20de%20ajuda");
  });
});
