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
const PLACEHOLDERS = [
  /seu\s+nome/i,
  /seu\s+neg[óo]cio/i,
  /servi[çc]os\s+que\s+oferece/i,
  /hor[áa]rio\s+de\s+atendimento/i,
  /seu\s+servi[çc]o/i,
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
export interface PersonaLike {
  name?: string;
  scenario?: string;
  description?: string;
  expectativaProximoPasso?: string;
}

export function validarPersona(persona: PersonaLike): string[] {
  const erros: string[] = [];
  if (!persona.name?.trim()) erros.push('name vazio');
  if (!persona.scenario?.trim()) erros.push('scenario vazio');
  if (!persona.description?.trim()) erros.push('description vazia');
  if (!persona.expectativaProximoPasso?.trim()) erros.push('expectativaProximoPasso ausente');
  return erros;
}
