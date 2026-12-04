import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  encontrarPlaceholders,
  temProximoPasso,
  avaliarResposta,
  validarPersona,
  type PersonaLike,
} from './quality-rules.js';

/**
 * TEST-001 — regras determinísticas do harness de qualidade.
 *
 * Contexto (05/12/2026): quatro bugs chegaram em produção (BUG-011 a BUG-015) e
 * NENHUM exigia IA para ser pego. Placeholder ("Seu Nome") e ausência de próximo
 * passo são verificáveis por código.
 */

describe('encontrarPlaceholders — BUG-011 nunca mais passa', () => {
  it.each([
    // O rótulo aparece como VALOR (o BUG-011 literal).
    ['Vi que seu nome é Seu Nome — posso te chamar assim?'],
    ['Anotei: Seu Negócio'],
    ['Registrei Serviços que oferece'],
    ['Seu horário é Horário de atendimento'],
    // Formas do template novo.
    ['Confirma: [seu nome], [seu negócio]?'],
  ])('reprova rótulo usado como valor: %s', (texto) => {
    expect(encontrarPlaceholders(texto).length).toBeGreaterThan(0);
  });

  it.each([
    // Perguntas e títulos legítimos — a suíte completa reprovou esses casos
    // duas vezes; eles NÃO são vazamento de template.
    ['Qual o seu negócio?'],
    ['Me diz seu nome pra eu começar.'],
    ['Qual seu horário de atendimento?'],
    ['📎 *Horário de atendimento* — "muda horário pra 8h às 20h"'],
    ['Prazer, Ana Karla! Vamos configurar sua Cleo.'],
  ])('NÃO reprova pergunta ou título legítimo: %s', (texto) => {
    expect(encontrarPlaceholders(texto)).toEqual([]);
  });
});

describe('temProximoPasso — o que o dono sentiu', () => {
  it.each([
    ['Escaneie o QR Code da tela pra conectar.'],
    ['Me diz seu nome pra eu começar.'],
    ['Acesse pelo computador: https://hicleo.com.br/conectar?code=X'],
    ['Vou avisar assim que alguém te chamar.'],
    ['Assim que você conectar, começo a cuidar dos clientes.'],
  ])('reconhece próximo passo explícito: %s', (texto) => {
    expect(temProximoPasso(texto)).toBe(true);
  });

  it('não reconhece resposta que só informa e para', () => {
    expect(temProximoPasso('Anotado.')).toBe(false);
    expect(temProximoPasso('Ok.')).toBe(false);
  });
});

describe('avaliarResposta — veredito combinado', () => {
  it('aprova resposta clara e sem placeholder', () => {
    const r = avaliarResposta('Perfeito, Ana! Escaneie o QR Code da tela pra conectar.');
    expect(r.reprovado).toBe(false);
    expect(r.falhas).toEqual([]);
  });

  it('reprova por placeholder mesmo com próximo passo presente', () => {
    const r = avaliarResposta('Vi que seu nome é Seu Nome. Responda "sim" pra confirmar.');
    expect(r.reprovado).toBe(true);
    expect(r.falhas.map((f) => f.regra)).toContain('placeholder-na-resposta');
  });

  it('reprova por ausência de próximo passo mesmo sem placeholder', () => {
    const r = avaliarResposta('Anotado.');
    expect(r.reprovado).toBe(true);
    expect(r.falhas.map((f) => f.regra)).toContain('sem-proximo-passo');
  });
});

describe('personas.json — toda persona declara a expectativa de próximo passo', () => {
  const personas: PersonaLike[] = JSON.parse(
    readFileSync(join(process.cwd(), '..', 'tests', 'e2e-quality', 'personas.json'), 'utf-8'),
  );

  it('tem pelo menos 19 personas', () => {
    expect(personas.length).toBeGreaterThanOrEqual(19);
  });

  it('todas passam no schema (CA-1 do TEST-001)', () => {
    const invalidas = personas
      .map((p) => ({ nome: p.name, erros: validarPersona(p) }))
      .filter((x) => x.erros.length > 0);

    expect(invalidas).toEqual([]);
  });

  /**
   * Os cenários que exercitam o caminho do DONO (quem fala com a Cleo para
   * configurar/consultar) — não o cliente final.
   *
   * NOTA: até 05/12/2026 havia personas com `dono_onboarding` e
   * `dono_consulta_clientes`, cenários que **não existiam** no harness. O teste
   * antigo checava `scenario.startsWith('dono_')` e passava justamente por isso:
   * validava uma convenção inventada, não a cobertura real. Os dois foram
   * renomeados para cenários que existem (`onboarding` e `owner_command`).
   */
  const CENARIOS_DO_DONO = ['onboarding', 'owner_command', 'follow-up-estagnado'];

  it('existe persona para cada cenário do caminho do DONO', () => {
    const semCobertura = CENARIOS_DO_DONO.filter(
      (cenario) => !personas.some((p) => p.scenario === cenario),
    );
    expect(semCobertura).toEqual([]);
  });

  it('a persona de onboarding espera ser chamada pelo nome do WhatsApp', () => {
    const ana = personas.find(
      (p) => p.scenario === 'onboarding' && /nome do WhatsApp|Seu Nome/i.test(p.expectativaProximoPasso || ''),
    );
    expect(ana).toBeDefined();
  });

  it('nenhuma persona usa cenário que não existe no harness', () => {
    // Espelho do union `Scenario` de tests/e2e-quality/config.ts. Se um cenário
    // novo nascer lá e não aqui, este teste pede a atualização — de propósito:
    // foi a ausência dessa checagem que deixou duas personas quebradas passarem.
    const CENARIOS_REAIS = new Set([
      'onboarding', 'client_message', 'owner_command', 'edge_case',
      'trial_flow', 'payment_webhook', 'invite_flow', 'prospection_response',
      'material_flow', 'local_classifier', 'configure_rules', 'degraded_fallback',
      'subscription_expired', 'subscription_renewal', 'cancellation_flow',
      'disconnect_collaborator', 'client_outside_hours', 'trial_limit_reached',
      'client_unknown_question', 'client_multi_request', 'client_sticker',
      'client_opt_out', 'follow-up-estagnado', 'equipe-atendente', 'solo-negocio-do-dono',
    ]);

    const invalidos = personas
      .filter((p) => !CENARIOS_REAIS.has(p.scenario || ''))
      .map((p) => `${p.name} → ${p.scenario}`);

    expect(invalidos).toEqual([]);
  });
});
