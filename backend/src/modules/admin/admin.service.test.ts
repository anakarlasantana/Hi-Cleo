import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * DEPLOY-007 — conexão da Cleo pela web, sem túnel SSH.
 *
 * O que estes testes protegem é o **contrato de segurança** da rota, não a
 * integração com a Evolution:
 *
 * - sem token não há acesso, e a rota responde 404 (não revela que existe);
 * - comparação em tempo constante, sem logar o token;
 * - a instância acessível é **uma** (`env.MONITOR_INSTANCE`), então `user-<id>` e
 *   `invite-*` são inalcançáveis por construção;
 * - o QR nunca entra em log nem em mensagem de erro.
 */

const envState = vi.hoisted(() => ({
  ADMIN_TOKEN: 'a'.repeat(32) as string | undefined,
  MONITOR_INSTANCE: 'secretary',
  SECRETARY_PHONE: '558597914065',
}));

vi.mock('../../shared/config/env.js', () => ({ env: envState }));

import { AdminService } from './admin.service.js';

const QR_FALSO = 'data:image/png;base64,AAAA';

function messagingFake(overrides: Record<string, any> = {}) {
  return {
    getStatus: vi.fn().mockResolvedValue('close'),
    getQrCode: vi.fn().mockResolvedValue(QR_FALSO),
    ...overrides,
  } as any;
}

function loggerFake() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any;
}

describe('AdminService — token (CA-1, CA-5)', () => {
  beforeEach(() => {
    envState.ADMIN_TOKEN = 'a'.repeat(32);
  });

  it('aceita o token configurado', () => {
    expect(new AdminService(messagingFake(), loggerFake()).tokenValido('a'.repeat(32))).toBe(true);
  });

  it.each([
    ['vazio', ''],
    ['nulo', null],
    ['indefinido', undefined],
    ['errado mesmo tamanho', 'b'.repeat(32)],
    ['prefixo do token', 'a'.repeat(31)],
    ['token + sobra', 'a'.repeat(33)],
  ])('recusa token %s', (_nome, valor) => {
    expect(new AdminService(messagingFake(), loggerFake()).tokenValido(valor as any)).toBe(false);
  });

  it('sem ADMIN_TOKEN configurado, nenhum token vale (rota inexistente)', () => {
    envState.ADMIN_TOKEN = undefined;
    expect(new AdminService(messagingFake(), loggerFake()).tokenValido('a'.repeat(32))).toBe(false);
  });

  it('não loga o token recebido ao recusar', () => {
    const logger = loggerFake();
    const segredoErrado = 'z'.repeat(32);

    new AdminService(messagingFake(), logger).tokenValido(segredoErrado);

    const chamadas = JSON.stringify([...logger.warn.mock.calls, ...logger.info.mock.calls]);
    expect(chamadas).not.toContain(segredoErrado);
  });
});

describe('AdminService — instância acessível é sempre MONITOR_INSTANCE (CA-4)', () => {
  it('consulta o estado só da secretary', async () => {
    const messaging = messagingFake();
    await new AdminService(messaging, loggerFake()).estado();

    expect(messaging.getStatus).toHaveBeenCalledTimes(1);
    expect(messaging.getStatus).toHaveBeenCalledWith('secretary');
  });

  it('busca o QR só da secretary', async () => {
    const messaging = messagingFake();
    await new AdminService(messaging, loggerFake()).qr();

    expect(messaging.getQrCode).toHaveBeenCalledWith('secretary');
  });

  it('não aceita nome de instância por parâmetro', () => {
    // Prova por construção: nenhum método público recebe instância. Se alguém
    // adicionar um parâmetro, este teste quebra e obriga a revisar o escopo.
    const servico = new AdminService(messagingFake(), loggerFake()) as any;
    expect(servico.estado.length).toBe(0);
    expect(servico.qr.length).toBe(0);
  });
});

describe('AdminService — estado e QR (CA-2, CA-3)', () => {
  it('conectado não busca QR', async () => {
    const messaging = messagingFake({ getStatus: vi.fn().mockResolvedValue('open') });

    const r = await new AdminService(messaging, loggerFake()).qr();

    expect(r.conectado).toBe(true);
    expect(r.qrCode).toBeNull();
    expect(messaging.getQrCode).not.toHaveBeenCalled();
  });

  it('desconectado devolve o QR', async () => {
    const r = await new AdminService(messagingFake(), loggerFake()).qr();

    expect(r.state).toBe('close');
    expect(r.conectado).toBe(false);
    expect(r.qrCode).toBe(QR_FALSO);
  });

  it('expoe o número esperado da Cleo', async () => {
    const r = await new AdminService(messagingFake(), loggerFake()).estado();
    expect(r.numeroEsperado).toBe('558597914065');
  });

  it('erro da Evolution vira close, não exceção', async () => {
    const messaging = messagingFake({
      getStatus: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    });

    const r = await new AdminService(messaging, loggerFake()).estado();

    expect(r.state).toBe('close');
    expect(r.conectado).toBe(false);
  });
});

describe('AdminService — o QR nunca vaza em log (CA-7)', () => {
  it('falha ao gerar QR não loga o conteúdo', async () => {
    const logger = loggerFake();
    const messaging = messagingFake({
      getQrCode: vi.fn().mockRejectedValue(new Error('400 Bad Request')),
    });

    const r = await new AdminService(messaging, logger).qr();

    expect(r.qrCode).toBeNull();
    const tudo = JSON.stringify([...logger.warn.mock.calls, ...logger.error.mock.calls]);
    expect(tudo).not.toContain(QR_FALSO);
    expect(tudo).not.toContain('base64');
  });

  it('sucesso também não loga o QR', async () => {
    const logger = loggerFake();

    await new AdminService(messagingFake(), logger).qr();

    const tudo = JSON.stringify([...logger.info.mock.calls, ...logger.warn.mock.calls]);
    expect(tudo).not.toContain(QR_FALSO);
  });
});
