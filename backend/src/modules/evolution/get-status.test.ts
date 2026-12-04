import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Regressão do BUG-018 (05/12/2026) — a causa raiz de "a Cleo não acompanha".
 *
 * A Evolution v2 responde ao connectionState com o estado ANINHADO:
 *
 *   { "instance": { "instanceName": "...", "state": "open" } }
 *
 * O adapter lia `response.data.state` (undefined nesse formato) e caía no
 * fallback `|| 'close'` — então getStatus devolvia 'close' SEMPRE.
 *
 * Cascata medida em produção:
 *   1. monitor via 'close' -> marcava a sessão `disconnected` a cada 5 min
 *   2. `findByInstance` filtra status='active' -> null
 *   3. processor: `if (!session) return` -> TODA mensagem de cliente descartada
 *   4. a Cleo ficava muda e "sem resposta" aparecia vazio, sem nenhum erro
 */

const get = vi.fn();

vi.mock('mercadopago', () => ({ MercadoPagoConfig: vi.fn(), Order: vi.fn() }));

import { EvolutionApiAdapter } from './evolution-api.adapter.js';

describe('EvolutionApiAdapter.getStatus — lê o estado ANINHADO da v2', () => {
  let adapter: EvolutionApiAdapter;

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new EvolutionApiAdapter('http://evo.test', 'key');
    (adapter as any).api = { get };
  });

  it('devolve "open" quando a v2 aninha em data.instance.state', async () => {
    get.mockResolvedValue({ data: { instance: { instanceName: 'user-1', state: 'open' } } });

    expect(await adapter.getStatus('user-1')).toBe('open');
  });

  it('devolve "close" quando a v2 diz close', async () => {
    get.mockResolvedValue({ data: { instance: { instanceName: 'user-1', state: 'close' } } });

    expect(await adapter.getStatus('user-1')).toBe('close');
  });

  it('devolve "connecting" quando a v2 diz connecting', async () => {
    get.mockResolvedValue({ data: { instance: { instanceName: 'user-1', state: 'connecting' } } });

    expect(await adapter.getStatus('user-1')).toBe('connecting');
  });

  it('continua aceitando o formato plano (v1/legado)', async () => {
    get.mockResolvedValue({ data: { state: 'open' } });

    expect(await adapter.getStatus('user-1')).toBe('open');
  });

  it('cai para "close" só quando não há estado nenhum', async () => {
    get.mockResolvedValue({ data: {} });

    expect(await adapter.getStatus('user-1')).toBe('close');
  });

  it('o bug não volta: open NÃO pode virar close', async () => {
    // Com a implementação anterior este teste falharia: data.state era undefined
    // no formato v2 e o fallback devolvia 'close'.
    get.mockResolvedValue({ data: { instance: { state: 'open' } } });

    expect(await adapter.getStatus('user-1')).not.toBe('close');
  });
});
