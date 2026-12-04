/**
 * Guarda contra loop entre dois agentes automáticos.
 *
 * POR QUE existe: em 05/12/2026 a Cleo entrou em loop com a saudação automática
 * do número do próprio dono. A cada resposta da Cleo, o outro robô respondia de
 * novo, e a Cleo respondia outra vez:
 *
 *   14:07:39  inbound   "Olá! 😊 Sou a assistente de Seu Nome. Já anotei..."
 *   14:07:40  outbound  "Não entendi bem. Pode reformular?"
 *   14:07:43  inbound   (mesma saudação)
 *   14:07:44  outbound  "Não entendi bem..."
 *   14:07:47  inbound   (mesma saudação)
 *
 * Consequências: queima token de IA a cada volta, inunda o número e aumenta o
 * risco de ban. Qualquer dono com saudação de WhatsApp Business ativa entra
 * nisso — não é caso isolado.
 *
 * Tudo aqui é puro (texto entra, decisão sai): dá para testar sem rede e sem IA.
 */

/** Frases que denunciam robô do outro lado. */
const PADROES_AUTO_RESPOSTA = [
  /sou a (assistente|cleo|secret[áa]ria)/i,
  /assistente (virtual|de atendimento)/i,
  /mensagem autom[áa]tica/i,
  /resposta autom[áa]tica/i,
  /(estou|estamos) fora do hor[áa]rio/i,
  /retornaremos? (em breve|no pr[óo]ximo)/i,
  /j[áa] anotei seu contato/i,
  /(no momento|agora) n[ãa]o (est[áa]|estamos) dispon[íi]ve(l|is)?/i,
  /seu contato foi (registrado|anotado)/i,
];

/** Normaliza para comparar textos com diferença de caixa/espaço/acento leve. */
function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * O texto recebido PARECE uma auto-resposta de outro robô?
 *
 * Quando é, não há nada a responder: o outro lado não é uma pessoa.
 */
export function pareceAutoResposta(texto: string): boolean {
  const t = (texto || '').trim();
  if (!t) return false;
  return PADROES_AUTO_RESPOSTA.some((re) => re.test(t));
}

export interface MensagemRecebida {
  texto: string;
  /** Epoch ms. */
  timestamp: number;
}

/** Janela em que repetição conta como loop. */
const JANELA_PADRAO_MS = 10 * 60 * 1000;
/** Quantas mensagens iguais na janela disparam o silêncio. */
const REPETICOES_PADRAO = 3;

/**
 * Repetição suspeita: N+ mensagens (incluindo a atual) com o mesmo texto
 * normalizado dentro da janela.
 *
 * Diferente de `pareceAutoResposta`: aqui o conteúdo pode ser qualquer coisa —
 * o sinal é a repetição mecânica, não a frase.
 */
export function repeticaoSuspeita(
  historico: MensagemRecebida[],
  agora: number,
  opcoes: { janelaMs?: number; repeticoes?: number; textoAtual?: string } = {},
): boolean {
  const janelaMs = opcoes.janelaMs ?? JANELA_PADRAO_MS;
  const minimo = opcoes.repeticoes ?? REPETICOES_PADRAO;
  const alvo = normalizar(opcoes.textoAtual ?? historico[historico.length - 1]?.texto ?? '');
  if (!alvo) return false;

  const naJanela = historico.filter((m) => agora - m.timestamp <= janelaMs);
  const iguais = naJanela.filter((m) => normalizar(m.texto) === alvo);

  return iguais.length >= minimo;
}

/**
 * Decisão única usada pelo processor.
 *
 * Ordem importa: auto-resposta é descartada sempre (economiza a chamada de IA);
 * repetição silencia para não alimentar o loop.
 */
export function deveSilenciarContato(
  textoAtual: string,
  historicoRecente: MensagemRecebida[],
  agora: number,
  opcoes: { janelaMs?: number; repeticoes?: number } = {},
): { silenciar: boolean; motivo?: 'auto-resposta' | 'repeticao' } {
  if (pareceAutoResposta(textoAtual)) {
    return { silenciar: true, motivo: 'auto-resposta' };
  }

  const comAtual: MensagemRecebida[] = [
    ...historicoRecente,
    { texto: textoAtual, timestamp: agora },
  ];

  if (repeticaoSuspeita(comAtual, agora, opcoes)) {
    return { silenciar: true, motivo: 'repeticao' };
  }

  return { silenciar: false };
}
