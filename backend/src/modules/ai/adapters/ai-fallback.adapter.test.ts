import { describe, it, expect, vi } from 'vitest';
import { AiFallbackAdapter } from './ai-fallback.adapter.js';

/**
 * Regressão do FIX-004 T-3 (05/12/2026).
 *
 * O log de falha despejava o `err` inteiro (AxiosError com stack, headers e
 * body). Em 04/12/2026 uma chave de Groq inválida gerou 7 blocos de ~2 KB em
 * 30 min e o sinal ficou soterrado no ruído do BullMQ. Agora o log carrega
 * provider + status + code + primeira linha da mensagem — o suficiente para o
 * operador saber o que corrigir, sem o corpo.
 */

const prompts = { system: 'sys', user: 'oi' };

function makeLogger() {
  const warn = vi.fn();
  return {
    logger: {
      child: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
      warn,
      info: vi.fn(),
      error: vi.fn(),
    } as any,
    warn,
  };
}

/** Erro no formato que o SDK do Groq lança (AuthenticationError). */
function erroAuth() {
  const err: any = new Error('401 {"error":{"message":"Invalid API Key","code":"invalid_api_key"}}');
  err.status = 401;
  err.code = 'invalid_api_key';
  err.stack = 'stack gigante\n'.repeat(200);
  return err;
}

describe('AiFallbackAdapter — log de falha enxuto', () => {
  it('loga provider, status e code — não o objeto de erro inteiro', async () => {
    const { logger, warn } = makeLogger();
    const falha = { name: 'Groq', adapter: { generateContent: vi.fn().mockRejectedValue(erroAuth()) } } as any;
    const ok = { name: 'Gemini', adapter: { generateContent: vi.fn().mockResolvedValue('resposta') } } as any;

    const fallback = new AiFallbackAdapter([falha, ok], logger, undefined, 5000);
    const result = await fallback.generateContent(prompts as any);

    expect(result).toBe('resposta');
    expect(warn).toHaveBeenCalled();

    const meta = warn.mock.calls[0][0];
    expect(meta.provider).toBe('Groq');
    expect(meta.status).toBe(401);
    expect(meta.code).toBe('invalid_api_key');
    expect(typeof meta.message).toBe('string');
  });

  it('não inclui a propriedade `err` (era o que trazia o corpo inteiro)', async () => {
    const { logger, warn } = makeLogger();
    const falha = { name: 'Groq', adapter: { generateContent: vi.fn().mockRejectedValue(erroAuth()) } } as any;
    const ok = { name: 'Gemini', adapter: { generateContent: vi.fn().mockResolvedValue('ok') } } as any;

    await new AiFallbackAdapter([falha, ok], logger, undefined, 5000).generateContent(prompts as any);

    expect(warn.mock.calls[0][0]).not.toHaveProperty('err');
  });

  it('trunca a mensagem em 160 chars (sem stack)', async () => {
    const { logger, warn } = makeLogger();
    const falha = { name: 'Groq', adapter: { generateContent: vi.fn().mockRejectedValue(erroAuth()) } } as any;
    const ok = { name: 'Gemini', adapter: { generateContent: vi.fn().mockResolvedValue('ok') } } as any;

    await new AiFallbackAdapter([falha, ok], logger, undefined, 5000).generateContent(prompts as any);

    const meta = warn.mock.calls[0][0];
    expect(meta.message.length).toBeLessThanOrEqual(160);
    expect(meta.message).not.toContain('stack gigante');
  });

  it('não loga nada quando o primeiro provider responde', async () => {
    const { logger, warn } = makeLogger();
    const ok = { name: 'Gemini', adapter: { generateContent: vi.fn().mockResolvedValue('ok') } } as any;

    await new AiFallbackAdapter([ok], logger, undefined, 5000).generateContent(prompts as any);

    expect(warn).not.toHaveBeenCalled();
  });
});
