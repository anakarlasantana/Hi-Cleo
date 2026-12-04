import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Gate de propriedade na SPEC — TEST-002 (camada L3).
 *
 * POR QUE existe: o `FIX-019` nasceu de um erro de MODELAGEM, não de código. Eu li
 * "business profile independente" na doc e implementei o dado do negócio como se
 * fosse da sessão. Nenhum ponto da esteira me obrigou a dizer, antes de escrever
 * código, **qual entidade** aquele dado pertencia.
 *
 * Agora a spec não existe sem responder três coisas:
 *
 *   entidade_principal: conta | sessao     ← de quem é o dado
 *   fonte_de_verdade:   <coluna/tabela>    ← onde isso está provado no banco
 *   prova_negativa:     <como o teste falha se errar a entidade>
 *
 * `prova_negativa` é o campo que teria me pegado: obriga a escrever **como o
 * teste falha**, não só o que ele verifica.
 *
 * As specs anteriores a esta regra ficam com `legacy: true` — cobrar de todas de
 * uma vez faria o gate nascer vermelho e virar ruído.
 */

const SPEC_DIR = join(process.cwd(), '..', 'spec');
const OBRIGATORIOS = ['entidade_principal', 'fonte_de_verdade', 'prova_negativa'] as const;
const VALORES_VALIDOS = ['conta', 'sessao'];

interface Spec {
  nome: string;
  frontmatter: Record<string, string>;
  legacy: boolean;
}

function lerSpecs(): Spec[] {
  if (!existsSync(SPEC_DIR)) return [];

  return readdirSync(SPEC_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const arquivo = join(SPEC_DIR, d.name, 'requisito.md');
      if (!existsSync(arquivo)) return null;

      const texto = readFileSync(arquivo, 'utf-8');
      const bloco = texto.match(/^---\n([\s\S]*?)\n---/);
      const frontmatter: Record<string, string> = {};

      for (const linha of (bloco?.[1] ?? '').split('\n')) {
        const m = linha.match(/^([a-z_]+):\s*(.*)$/);
        if (m) frontmatter[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
      }

      return { nome: d.name, frontmatter, legacy: frontmatter.legacy === 'true' };
    })
    .filter((s): s is Spec => s !== null);
}

describe('TEST-002 L3 — toda spec nova declara a entidade e a prova negativa', () => {
  const specs = lerSpecs();

  it('encontrou as specs', () => {
    expect(specs.length).toBeGreaterThan(25);
  });

  it.each(OBRIGATORIOS)('as specs novas declaram "%s"', (campo) => {
    const faltando = specs
      .filter((s) => !s.legacy)
      .filter((s) => !s.frontmatter[campo])
      .map((s) => s.nome);

    expect(faltando).toEqual([]);
  });

  it('entidade_principal só aceita conta ou sessao', () => {
    const invalidas = specs
      .filter((s) => !s.legacy && s.frontmatter.entidade_principal)
      .filter((s) => !VALORES_VALIDOS.includes(s.frontmatter.entidade_principal))
      .map((s) => `${s.nome}: ${s.frontmatter.entidade_principal}`);

    expect(invalidas).toEqual([]);
  });

  it('a prova_negativa descreve como o teste FALHA (não só o que verifica)', () => {
    // Heurística mínima: precisa mencionar falha/erro/vermelho ou "não".
    const fracas = specs
      .filter((s) => !s.legacy && s.frontmatter.prova_negativa)
      .filter((s) => !/falh|erro|vermelh|incorret|errad|n[ãa]o /i.test(s.frontmatter.prova_negativa))
      .map((s) => s.nome);

    expect(fracas).toEqual([]);
  });

  it('FIX-019 e TEST-002 são o padrão de referência', () => {
    const referencia = specs.filter(
      (s) => s.nome.startsWith('FIX-019') || s.nome.startsWith('TEST-002'),
    );
    expect(referencia.length).toBe(2);
    expect(referencia.every((s) => !s.legacy)).toBe(true);
    expect(referencia.every((s) => s.frontmatter.entidade_principal === 'conta')).toBe(true);
  });
});
