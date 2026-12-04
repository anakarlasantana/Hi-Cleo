import { describe, it, expect } from 'vitest';
import { buildFallbackReply } from './generate-client-reply.js';

/**
 * FIX-016 (05/12/2026) — a saudação ao cliente precisa dizer com QUEM ele fala.
 *
 * Em produção a Cleo respondeu:
 *   "Olá! 😊 Sou a assistente de Seu Nome. Já anotei seu contato..."
 *
 * Dois problemas:
 *   1. não se apresentava pelo próprio nome — o cliente não sabe com quem fala
 *   2. `user.name` estava com o rótulo do template ("Seu Nome") e vazou para a
 *      saudação, deixando visível que o sistema não foi configurado
 */

const negocio = (ownerName: string, toneOfVoice = 'friendly_professional') =>
  ({ ownerName, toneOfVoice, services: [], rules: [] }) as any;

describe('buildFallbackReply — saudação se apresenta como Cleo', () => {
  it.each(['formal', 'casual', 'friendly_professional'])(
    'menciona "Cleo" no tom %s',
    (tom) => {
      expect(buildFallbackReply(negocio('Salão da Ana', tom), false)).toContain('Cleo');
    },
  );

  it('usa a variante formal com o nome do negócio', () => {
    const r = buildFallbackReply(negocio('Salão da Ana', 'formal'), false);
    expect(r).toContain('Sou a Cleo');
    expect(r).toContain('de Salão da Ana');
  });

  it('usa a variante casual com o nome do negócio', () => {
    const r = buildFallbackReply(negocio('Salão da Ana', 'casual'), false);
    expect(r).toContain('Sou a Cleo');
    expect(r).toContain('de Salão da Ana');
  });

  it('variante padrão é a frase completa esperada', () => {
    const r = buildFallbackReply(negocio('Salão da Ana'), false);
    expect(r).toBe(
      'Olá! 😊 Sou a Cleo, a assistente de Salão da Ana. Já anotei seu contato e vamos te retornar em breve!',
    );
  });
});

describe('buildFallbackReply — placeholder não vaza para o cliente', () => {
  it.each(['Seu Nome', 'seu nome', 'SEU NOME'])(
    'omite o nome quando ownerName é o rótulo: %s',
    (placeholder) => {
      const r = buildFallbackReply(negocio(placeholder), false);
      expect(r).not.toContain('Seu Nome');
      expect(r).toContain('Sou a Cleo');
      // sem " de X" — a frase fica sem o nome do negócio
      expect(r).not.toMatch(/assistente de /i);
    },
  );

  it('omite o nome quando ownerName é telefone', () => {
    const r = buildFallbackReply(negocio('+5511999999999'), false);
    expect(r).not.toContain('5511999999999');
    expect(r).toContain('Sou a Cleo');
  });

  it('omite quando ownerName é vazio', () => {
    const r = buildFallbackReply(negocio(''), false);
    expect(r).toContain('Sou a Cleo');
    expect(r).not.toMatch(/assistente de /i);
  });
});
