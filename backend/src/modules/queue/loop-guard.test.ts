import { describe, it, expect } from 'vitest';
import {
  pareceAutoResposta,
  repeticaoSuspeita,
  deveSilenciarContato,
} from './loop-guard.js';

/**
 * FIX-014 — loop entre dois agentes automáticos (05/12/2026).
 *
 * A Cleo respondeu "Não entendi bem" 3× em 8 segundos porque o número do próprio
 * dono tinha saudação automática: cada resposta da Cleo disparava a saudação de
 * volta. Queima token de IA a cada volta, inunda o número e arrisca ban.
 */

const AGORA = 1_800_000_000_000;
const min = (n: number) => n * 60 * 1000;

describe('pareceAutoResposta — identifica robô do outro lado', () => {
  it.each([
    ['Olá! 😊 Sou a assistente de Seu Nome. Já anotei seu contato e vamos te retornar em breve!'],
    ['Mensagem automática: estamos fora do horário de atendimento.'],
    ['Boa tarde! Sou a Cleo, assistente do Salão. Retornaremos em breve.'],
    ['Seu contato foi registrado.'],
    ['No momento não estamos disponíveis.'],
  ])('detecta: %s', (texto) => {
    expect(pareceAutoResposta(texto)).toBe(true);
  });

  it.each([
    ['Oi, queria saber o preço do corte'],
    ['Tem horário amanhã de manhã?'],
    ['Qual o endereço de vocês?'],
    [''],
  ])('não confunde mensagem humana: %s', (texto) => {
    expect(pareceAutoResposta(texto)).toBe(false);
  });
});

describe('repeticaoSuspeita — 3+ iguais na janela', () => {
  it('detecta 3 mensagens iguais em 10 min', () => {
    const historico = [
      { texto: 'oi', timestamp: AGORA - min(1) },
      { texto: 'oi', timestamp: AGORA - min(2) },
      { texto: 'oi', timestamp: AGORA },
    ];

    expect(repeticaoSuspeita(historico, AGORA)).toBe(true);
  });

  it('ignora diferença de caixa e espaço', () => {
    const historico = [
      { texto: 'Oi  Tudo Bem', timestamp: AGORA - min(1) },
      { texto: 'oi tudo bem', timestamp: AGORA - min(2) },
      { texto: 'OI TUDO BEM', timestamp: AGORA },
    ];

    expect(repeticaoSuspeita(historico, AGORA)).toBe(true);
  });

  it('2 mensagens não bastam (evita silenciar conversa normal)', () => {
    const historico = [
      { texto: 'oi', timestamp: AGORA - min(1) },
      { texto: 'oi', timestamp: AGORA },
    ];

    expect(repeticaoSuspeita(historico, AGORA)).toBe(false);
  });

  it('mensagens diferentes não disparam', () => {
    const historico = [
      { texto: 'oi', timestamp: AGORA - min(1) },
      { texto: 'quanto custa?', timestamp: AGORA - min(2) },
      { texto: 'tem horário?', timestamp: AGORA },
    ];

    expect(repeticaoSuspeita(historico, AGORA)).toBe(false);
  });

  it('repetição FORA da janela não conta', () => {
    const historico = [
      { texto: 'oi', timestamp: AGORA - min(30) },
      { texto: 'oi', timestamp: AGORA - min(20) },
      { texto: 'oi', timestamp: AGORA },
    ];

    expect(repeticaoSuspeita(historico, AGORA)).toBe(false);
  });
});

describe('deveSilenciarContato — decisão do processor', () => {
  it('silencia por auto-resposta (antes de qualquer chamada de IA)', () => {
    const r = deveSilenciarContato(
      'Olá! Sou a assistente de Seu Nome. Já anotei seu contato.',
      [],
      AGORA,
    );

    expect(r.silenciar).toBe(true);
    expect(r.motivo).toBe('auto-resposta');
  });

  it('silencia por repetição', () => {
    const r = deveSilenciarContato('oi', [
      { texto: 'oi', timestamp: AGORA - min(1) },
      { texto: 'oi', timestamp: AGORA - min(2) },
    ], AGORA);

    expect(r.silenciar).toBe(true);
    expect(r.motivo).toBe('repeticao');
  });

  it('NÃO silencia conversa normal', () => {
    const r = deveSilenciarContato('quanto custa o corte?', [
      { texto: 'oi', timestamp: AGORA - min(3) },
    ], AGORA);

    expect(r.silenciar).toBe(false);
  });

  it('prova do incidente: a saudação real não gera resposta', () => {
    const saudacao =
      'Olá! 😊 Sou a assistente de Seu Nome. Já anotei seu contato e vamos te retornar em breve!';

    expect(deveSilenciarContato(saudacao, [], AGORA).silenciar).toBe(true);
  });
});
