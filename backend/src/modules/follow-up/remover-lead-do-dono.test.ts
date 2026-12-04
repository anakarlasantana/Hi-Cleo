import { describe, it, expect } from 'vitest';
import { removerLeadDoDono } from './follow-up.cron.js';

/**
 * Regressão do BUG-013 / FIX-006 (05/12/2026).
 *
 * O dono conversando com a Cleo cria um lead com o PRÓPRIO número (necessário
 * para persistir o histórico). Em produção o único registro em `leads` era a
 * própria dona — e, com o FIX-005 corrigido, o follow-up passaria a alertá-la
 * como "cliente esperando retorno".
 *
 * O filtro compara em dígitos: `+55 85 98708-4847` e `5585987084847` são o
 * mesmo número; sem normalizar, formatar o cadastro fura a regra.
 */
describe('removerLeadDoDono — o dono não é cliente dele mesmo', () => {
  const dono = '5585987084847';

  it('remove o lead cujo telefone é o do dono', () => {
    const leads = [
      { name: 'Dono', phone: '5585987084847' },
      { name: 'Cliente A', phone: '5511999998888' },
    ];

    expect(removerLeadDoDono(leads, dono)).toEqual([{ name: 'Cliente A', phone: '5511999998888' }]);
  });

  it('remove mesmo com formatação diferente (normaliza para dígitos)', () => {
    const leads = [{ name: 'Dono', phone: '+55 85 98708-4847' }];

    expect(removerLeadDoDono(leads, dono)).toEqual([]);
  });

  it('mantém todos quando nenhum é o dono', () => {
    const leads = [
      { name: 'A', phone: '5511999998888' },
      { name: 'B', phone: '5521988887777' },
    ];

    expect(removerLeadDoDono(leads, dono)).toHaveLength(2);
  });

  it('sem telefone do dono, não filtra nada (fail-open)', () => {
    const leads = [{ name: 'A', phone: '5511999998888' }];

    expect(removerLeadDoDono(leads, null)).toHaveLength(1);
    expect(removerLeadDoDono(leads, '')).toHaveLength(1);
    expect(removerLeadDoDono(leads, undefined)).toHaveLength(1);
  });

  it('lead sem telefone não é confundido com o dono', () => {
    const leads = [{ name: 'Sem fone', phone: null }];

    expect(removerLeadDoDono(leads, dono)).toHaveLength(1);
  });
});
