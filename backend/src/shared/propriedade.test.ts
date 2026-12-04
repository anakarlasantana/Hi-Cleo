import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guarda de PROPRIEDADE — FIX-019 / TEST-002 (camada L4).
 *
 * POR QUE existe: um bug de modelagem virou codigo sem ninguem perceber. O
 * produto vende plano por número e o dono é a ENTIDADE do negócio, não uma
 * sessão — mas três consultas resolviam ativo do negócio por `user.id` (a sessão
 * do atendente). O atendente não tem perfil próprio, então o cliente recebia
 * resposta genérica; e o dono, que não conecta nada em Equipe, deixava o limite
 * do plano em zero.
 *
 * Recomendação em prompt é probabilística. Este arquivo é mecânico: se alguém
 * reintroduzir o padrão, o build quebra.
 *
 * A pergunta que resolve qualquer dúvida nova:
 *   "se o dono contratar mais um atendente, este dado deve ser o mesmo nos dois
 *    números?"  Sim → conta (`contaDe`).  Não → sessão (`user.id`).
 */

const src = (arquivo: string) => readFileSync(join(process.cwd(), 'src', arquivo), 'utf-8');

/** Linhas do arquivo que casam com o padrão, com número — facilita o conserto. */
function ocorrencias(arquivo: string, padrao: RegExp): string[] {
  return src(arquivo)
    .split('\n')
    .map((linha, i) => ({ linha, n: i + 1 }))
    .filter(({ linha }) => padrao.test(linha))
    .map(({ linha, n }) => `${arquivo}:${n}: ${linha.trim()}`);
}

describe('FIX-019 — ativo do NEGÓCIO não pode ser resolvido por sessão', () => {
  const PROCESSOR = 'modules/queue/message.processor.ts';

  it.each([
    ['perfil do negócio', /getBusiness\(\s*user\.id\s*\)/],
    ['salvar material', /findOrCreate\(\s*user\.id\s*,\s*'materials'/],
    ['ler material', /findByPhone\(\s*user\.id\s*,\s*'materials'/],
  ])('%s não usa user.id (a sessão)', (_nome, padrao) => {
    expect(ocorrencias(PROCESSOR, padrao)).toEqual([]);
  });

  it('o processor resolve o negócio pela conta', () => {
    expect(ocorrencias(PROCESSOR, /contaDe\(user\)/).length).toBeGreaterThanOrEqual(3);
  });

  it('o processor importa o resolver canônico', () => {
    expect(ocorrencias(PROCESSOR, /import \{ contaDe \}/).length).toBe(1);
  });
});

describe('FIX-019 — colaborador não tem perfil de negócio próprio', () => {
  it('acceptInvite não cria business para o colaborador', () => {
    const alvo = 'modules/invites/invites.service.ts';
    expect(ocorrencias(alvo, /createBusiness\(\s*collaborator\.id/)).toEqual([]);
  });
});

describe('FIX-019 — slots e expiração resolvem pela conta', () => {
  it.each([
    ['modules/plans/plans.repository.ts'],
    ['modules/cancellation/cancellation.repository.ts'],
  ])('%s filtra por owner_user_id (sessões da conta)', (arquivo) => {
    expect(ocorrencias(arquivo, /ownerUserId/).length).toBeGreaterThanOrEqual(1);
  });

  it('plans.repository não conta sessões só do dono', () => {
    const alvo = 'modules/plans/plans.repository.ts';
    // O padrão antigo: `and(eq(whatsappSessions.userId, userId), eq(status,'active'))`
    expect(
      ocorrencias(alvo, /and\(eq\(whatsappSessions\.userId, userId\)/),
    ).toEqual([]);
  });
});

describe('conversas continuam por SESSÃO (decisão A, não regride)', () => {
  it('leads, mensagens e follow-ups seguem escopados por user.id', () => {
    // Se alguém "corrigir" isto para a conta, o atendente passaria a ver as
    // conversas dos colegas — o que a spec proíbe explicitamente.
    expect(src('modules/leads/leads.repository.ts')).toContain('eq(leads.userId, userId)');
    expect(src('modules/follow-up/follow-up.repository.ts')).toContain('eq(leads.userId, userId)');
  });
});
