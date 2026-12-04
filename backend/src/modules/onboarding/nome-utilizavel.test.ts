import { describe, it, expect } from 'vitest';
import { nomeUtilizavel, negocioUtilizavel } from './onboarding.service.js';

/**
 * Regressão do FIX-003 (04/12/2026).
 *
 * O onboarding respondeu "Vi que seu nome é Seu Nome — posso te chamar assim?"
 * e gravou `{"nome":"Seu Nome","servicos":"Serviços que oferece"}`. O template
 * de ativação pede "ATIVAR-XXXX | Seu Nome | Seu Negócio | Serviços que oferece
 * | Horário de atendimento"; quando a pessoa manda o texto como está, o parser
 * aceita os RÓTULOS como dado.
 */
describe('nomeUtilizavel — guarda de placeholder do template', () => {
  it.each([
    ['Seu Nome'],
    ['seu nome'],
    ['SEU NOME'],
    ['Seu Negócio'],
    ['seu negocio'],
    ['Serviços que oferece'],
    ['serviços que oferece'],
    ['Horário de atendimento'],
    ['horário'],
    ['Nome'],
    ['nome'],
  ])('rejeita o rótulo do template: %s', (valor) => {
    expect(nomeUtilizavel(valor)).toBeUndefined();
  });

  // FIX-015: o template passou a usar colchetes (`[seu nome]`) para deixar
  // inequívoco o que substituir. Quem copiar o texto literal — com colchetes
  // ou parênteses — não pode gravar o rótulo como dado.
  it.each([
    ['[seu nome]'],
    ['[Seu Nome]'],
    ['[seu negócio]'],
    ['[serviços]'],
    ['[serviços que oferece]'],
    ['[horário]'],
    ['[horário de atendimento]'],
    ['(seu nome)'],
    ['<seu nome>'],
    [' [seu nome] '],
  ])('rejeita o rótulo entre colchetes: %s', (valor) => {
    expect(nomeUtilizavel(valor)).toBeUndefined();
    expect(negocioUtilizavel(valor)).toBeUndefined();
  });

  it.each([
    [''],
    ['   '],
    [null],
    [undefined],
  ])('rejeita vazio: %s', (valor) => {
    expect(nomeUtilizavel(valor as any)).toBeUndefined();
  });

  it.each([
    ['+5511999999999'],
    ['5511999999999'],
    ['(11) 99999-9999'],
    ['11 99999-9999'],
  ])('rejeita telefone: %s', (valor) => {
    expect(nomeUtilizavel(valor)).toBeUndefined();
  });

  it.each([
    ['Ana Karla'],
    ['João'],
    ['Maria Silva'],
    ['Ana'],
  ])('aceita nome real: %s', (valor) => {
    expect(nomeUtilizavel(valor)).toBe(valor);
  });

  it('remove espaços nas pontas do nome real', () => {
    expect(nomeUtilizavel('  Ana Karla  ')).toBe('Ana Karla');
  });

  it('aceita nome que CONTÉM a palavra nome (não é rótulo)', () => {
    // A guarda é ancorada (^...$): "Nome de Jesus" é nome, não placeholder.
    expect(nomeUtilizavel('Nome de Jesus')).toBe('Nome de Jesus');
  });
});

/**
 * Regressão do BUG-015 / FIX-008 (05/12/2026): `saveBusinessProfileAndRules`
 * gravava `services: data.negocio` — o SERVIÇO recebia uma cópia do NOME do
 * negócio. Em produção: name = services = "Engenheira de software", type = "".
 */
describe('negocioUtilizavel — campos do negócio', () => {
  it.each([
    ['Seu Negócio'],
    ['Serviços que oferece'],
    ['horário de atendimento'],
    [''],
    [null],
  ])('rejeita o rótulo/vazio: %s', (valor) => {
    expect(negocioUtilizavel(valor as any)).toBeUndefined();
  });

  it.each([
    ['Engenheira de software'],
    ['Salão de beleza'],
    ['Oficina mecânica'],
  ])('aceita valor real: %s', (valor) => {
    expect(negocioUtilizavel(valor)).toBe(valor);
  });

  it('rejeita telefone (não é nome de negócio)', () => {
    expect(negocioUtilizavel('+5511999999999')).toBeUndefined();
  });
});
