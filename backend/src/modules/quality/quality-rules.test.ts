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
    ['Vi que seu nome é Seu Nome — posso te chamar assim?'],
    ['Qual o seu negócio?'],
    ['Me conta os Serviços que oferece'],
    ['Qual seu Horário de atendimento?'],
  ])('reprova resposta com rótulo do template: %s', (texto) => {
    expect(encontrarPlaceholders(texto).length).toBeGreaterThan(0);
  });

  it('não reprova resposta com nome real', () => {
    expect(encontrarPlaceholders('Prazer, Ana Karla! Vamos configurar sua Cleo.')).toEqual([]);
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

  it('existe persona do caminho do DONO (o trecho que nenhum cenário cobria)', () => {
    const donos = personas.filter((p) => (p.scenario || '').startsWith('dono_'));
    expect(donos.length).toBeGreaterThanOrEqual(2);
  });

  it('a persona do dono espera ser chamada pelo nome do WhatsApp', () => {
    const ana = personas.find((p) => p.scenario === 'dono_onboarding');
    expect(ana).toBeDefined();
    expect(ana!.expectativaProximoPasso).toMatch(/nome do WhatsApp|Seu Nome/i);
  });
});
