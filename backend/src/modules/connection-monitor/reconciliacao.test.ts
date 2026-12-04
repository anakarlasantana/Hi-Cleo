import { describe, it, expect } from 'vitest';
import { decidirReconciliacao } from './connection-monitor.cron.js';

/**
 * Regressão do FIX-009 (05/12/2026).
 *
 * A sessão da dona ficou `disconnected` no banco enquanto a Evolution dizia
 * `open` — o webhook `connection.update:open` se perdeu num restart do backend.
 * O monitor só sabia marcar queda (`markDisconnected`), nunca reativar. Como
 * `findByInstance` filtra `status='active'`, o processor descartava TODA
 * mensagem de cliente em silêncio: o produto parava de atender.
 *
 * Linha do tempo medida em produção:
 *   connected_at    13:09:24
 *   disconnected_at 13:10:00   (36 s depois)
 *   ... e nunca mais voltou
 */
describe('decidirReconciliacao — a Evolution é a fonte da verdade', () => {
  it('reativa quando Evolution diz open mas o banco está disconnected', () => {
    expect(decidirReconciliacao('open', 'disconnected')).toBe('reativar');
  });

  it('reativa quando o banco está pending', () => {
    expect(decidirReconciliacao('open', 'pending')).toBe('reativar');
  });

  it('desconecta quando Evolution diz close e o banco está active', () => {
    expect(decidirReconciliacao('close', 'active')).toBe('desconectar');
  });

  it('desconecta com connecting também (não é open)', () => {
    expect(decidirReconciliacao('connecting', 'active')).toBe('desconectar');
  });

  it('não faz nada quando os dois concordam (open/active)', () => {
    expect(decidirReconciliacao('open', 'active')).toBe('nada');
  });

  it('não faz nada quando os dois concordam (close/disconnected)', () => {
    expect(decidirReconciliacao('close', 'disconnected')).toBe('nada');
  });

  it('cobre o caso real: open + disconnected não pode virar "nada"', () => {
    // Este é o bug: antes a função não existia e o `if (status !== 'close') return`
    // saía sem fazer nada, deixando a sessão morta para sempre.
    const acao = decidirReconciliacao('open', 'disconnected');
    expect(acao).not.toBe('nada');
    expect(acao).toBe('reativar');
  });
});
