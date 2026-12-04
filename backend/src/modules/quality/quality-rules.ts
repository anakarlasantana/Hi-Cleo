/**
 * Regras determinísticas do harness de qualidade.
 *
 * POR QUE existem separadas do judge: o judge usa IA (não-determinístico, custa
 * token e pode passar por cima de um erro óbvio). Algumas falhas NÃO precisam de
 * julgamento — são regra. Em 05/12/2026 quatro bugs chegaram em produção
 * (BUG-011 a BUG-015) e nenhum deles exigia IA para ser pego: placeholders
 * ("Seu Nome") e ausência de próximo passo são verificáveis por código.
 *
 * Tudo aqui é puro: entra texto/scores, sai veredito. Sem rede, sem IA.
 */

/** Rótulos do template de ativação que NUNCA podem aparecer numa resposta. */
/**
 * Rótulos do template que NUNCA podem aparecer como DADO numa resposta.
 *
 * HISTÓRICO DE ERROS (a suíte completa pegou os dois):
 *
 * 1. `/seu\s+nome/i` reprovava o onboarding legítimo — a Cleo PERGUNTA "qual o
 *    seu negócio?".
 * 2. A tentativa de corrigir exigindo CAIXA ALTA tambem falhou: a Cleo usa
 *    "Horário de atendimento" e "Serviços" como TÍTULOS no menu de ajuda.
 *
 * Conclusão: o rótulo do template é uma expressão comum em português; casar a
 * frase solta nunca vai ser confiável. O sinal real do BUG-011 é o rótulo usado
 * **como valor** — "vi que seu nome é Seu Nome" — ou a forma entre colchetes, que
 * só existe no template.
 *
 * Preferimos PRECISÃO a cobertura: um falso positivo reprova uma conversa boa e
 * polui o relatório inteiro (aconteceu 2× em 11 cenários).
 */
const PLACEHOLDERS = [
  // Formas do template novo — inequívocas.
  /\[seu\s+nome\]/i,
  /\[seu\s+neg[óo]cio\]/i,
  /\[servi[çc]os[^\]]*\]/i,
  /\[hor[áa]rio[^\]]*\]/i,
  // Rótulo usado como VALOR da conversa (o BUG-011 literal).
  //
  // Sem `\b` no início: `é` é acentuado e NÃO é `\w` em JS sem a flag `u`, então
  // `\bé` nunca casa. O gatilho é a palavra que introduz o valor (é / chamar de /
  // anotei / registrei); a frase sozinha ("Horário de atendimento" num menu) não
  // basta.
  /(?:é|chamar(?:\s+de)?|chamo\s+de|anotei|registrei)\s*:?\s*(?:seu\s+nome|seu\s+neg[óo]cio|servi[çc]os\s+que\s+oferece|hor[áa]rio\s+de\s+atendimento)/i,
];

export interface FalhaDeterministica {
  /** Slug curto, usado no relatório. */
  regra: string;
  /** Trecho que disparou a regra (para o relatório apontar o problema). */
  trecho: string;
}

/**
 * Placeholder do template vazando na resposta.
 *
 * Caso real (BUG-011): a Cleo respondeu "Vi que seu nome é Seu Nome — posso te
 * chamar assim?". O cliente vê um dado que não é dele.
 */
export function encontrarPlaceholders(texto: string): FalhaDeterministica[] {
  const achados: FalhaDeterministica[] = [];
  for (const re of PLACEHOLDERS) {
    const m = texto.match(re);
    if (m) achados.push({ regra: 'placeholder-na-resposta', trecho: m[0] });
  }
  return achados;
}

/**
 * A resposta precisa deixar claro o que acontece agora.
 *
 * O dono relatou: "não fica claro o passo e os próximos passos". Uma resposta
 * sem verbo de ação nem referência a uma etapa deixa o usuário parado.
 *
 * Heurística (não substitui o judge, mas barra o caso óbvio): a resposta precisa
 * conter ao menos um marcador de próximo passo.
 */
const MARCADORES_PROXIMO_PASSO = [
  /escaneie|escanear|qr\s*code/i,
  /responda|me\s+diz|me\s+diga|manda\s+aqui|digite/i,
  /acesse|abra\s+a\s+tela|volte\s+para\s+a\s+tela/i,
  /vou\s+(te\s+)?(avisar|mandar|enviar|verificar|procurar)/i,
  /pr[óo]xim[oa]s?\s+passos?/i,
  /quando\s+.*\b(podemos|posso|consigo)\b/i,
  /assim\s+que\s+/i,
];

export function temProximoPasso(texto: string): boolean {
  return MARCADORES_PROXIMO_PASSO.some((re) => re.test(texto));
}

/**
 * Veredito determinístico da resposta.
 *
 * `reprovado` = há falha que não precisa de IA para decidir.
 */
export function avaliarResposta(texto: string): {
  reprovado: boolean;
  falhas: FalhaDeterministica[];
  proximoPasso: boolean;
} {
  const falhas = encontrarPlaceholders(texto);
  const proximoPasso = temProximoPasso(texto);

  // Placeholder reprova sempre. Ausência de próximo passo também — é o que o
  // dono sentiu na prática ("não fica claro o passo").
  if (!proximoPasso) {
    falhas.push({ regra: 'sem-proximo-passo', trecho: texto.slice(0, 80) });
  }

  return { reprovado: falhas.length > 0, falhas, proximoPasso };
}

/**
 * Schema mínimo de uma persona do harness.
 *
 * CA-1 do TEST-001: toda persona precisa declarar o que o CLIENTE deve entender
 * que acontece depois. Sem isso o judge não tem contra o que comparar.
 */
/**
 * Papel do usuário que o CENÁRIO monta — não da persona.
 *
 * A persona é quem manda a mensagem. Nos cenários de cliente, ela fala com um
 * número do negócio; este campo diz de quem é esse número:
 *
 *   'dono'      → conta Solo: o número é do próprio dono (que é a conta e a sessão)
 *   'atendente' → conta Equipe/Empresa: o número é de um colaborador (sessão),
 *                 e o negócio continua sendo o da conta
 *
 * FIX-019 / TEST-002: declarar `atendente` e criar usuário sem `owner_user_id`
 * monta um "dono disfarçado"; declarar `dono` e criar colaborador testa a
 * entidade errada. Nos dois casos o teste mediria outra coisa — e passaria verde.
 */
export type PapelDaPersona = 'dono' | 'atendente';

export interface PersonaLike {
  name?: string;
  scenario?: string;
  description?: string;
  expectativaProximoPasso?: string;
  papel?: string;
}

export function validarPersona(persona: PersonaLike): string[] {
  const erros: string[] = [];
  if (!persona.name?.trim()) erros.push('name vazio');
  if (!persona.scenario?.trim()) erros.push('scenario vazio');
  if (!persona.description?.trim()) erros.push('description vazia');
  if (!persona.expectativaProximoPasso?.trim()) erros.push('expectativaProximoPasso ausente');
  if (!persona.papel?.trim()) {
    erros.push('papel ausente (dono|atendente) — sem ele o cenário pode montar a entidade errada');
  } else if (persona.papel !== 'dono' && persona.papel !== 'atendente') {
    erros.push(`papel inválido: "${persona.papel}" (use dono|atendente)`);
  }
  return erros;
}

/**
 * O cenário montou a entidade que a persona declara?
 *
 * Chamado no setup, ANTES da primeira mensagem: falhar aqui é barato; falhar no
 * fim é um relatório enganoso.
 */
export function validarPapelDaPersona(
  papel: PapelDaPersona,
  usuarioCriado: { ownerUserId?: string | null; id?: string },
): string[] {
  const temDono = Boolean(usuarioCriado.ownerUserId);
  const erros: string[] = [];

  if (papel === 'atendente' && !temDono) {
    erros.push(
      'persona é ATENDENTE mas o usuário criado não tem owner_user_id — ' +
      'o harness montou um dono disfarçado (use createTestUser({ ownerUserId }))',
    );
  }

  if (papel === 'dono' && temDono) {
    erros.push(
      'persona é DONO mas o usuário criado tem owner_user_id — ' +
      'é um colaborador sendo testado como dono',
    );
  }

  return erros;
}
