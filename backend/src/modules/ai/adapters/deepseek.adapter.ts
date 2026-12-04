import axios from 'axios';
import type { AiPort } from '../../../shared/ports/ai.port.js';
import { env } from '../../../shared/config/env.js';
import { stripThinkingTags } from '../../../shared/middleware/sanitize.js';

/**
 * Modelos DeepSeek.
 *
 * `deepseek-flash` e `deepseek-v4-pro` são os nomes que a conta devolve em
 * `GET /models`; os antigos (`deepseek-chat`, `deepseek-reasoner`) continuam
 * aceitos como alias, mas `deepseek-v4-flash` **não existe** e só desperdiçava
 * uma tentativa antes de cair no próximo.
 *
 * `DEEPSEEK_MODEL` (env) tem precedência — estava declarado no schema e nunca era
 * lido, então trocar de modelo exigia editar código.
 */
export const DEEPSEEK_MODELS = ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'];

export function modelosDeepSeek(): string[] {
  const preferido = (env.DEEPSEEK_MODEL || '').trim();
  const lista = preferido ? [preferido, ...DEEPSEEK_MODELS] : [...DEEPSEEK_MODELS];
  return [...new Set(lista)];
}

export class DeepSeekAdapter implements AiPort {
  private apiKey: string;
  private baseURL = 'https://api.deepseek.com/chat/completions';
  private models: string[];
  private activeIndex = 0;

  constructor(models = modelosDeepSeek()) {
    this.apiKey = env.DEEPSEEK_API_KEY || '';
    this.models = models;
  }

  get activeModel(): string {
    return this.models[this.activeIndex];
  }

  async generateContent(prompts: string[]): Promise<string> {
    const response = await axios.post(
      this.baseURL,
      {
        model: this.activeModel,
        messages: [
          { role: 'system', content: prompts[0] },
          { role: 'user', content: prompts.slice(1).join('\n') },
        ],
        temperature: 0.3,
        // Os modelos atuais são de RACIOCÍNIO: parte do orçamento vira
        // `reasoning_content` e o `content` fica vazio se o limite for curto
        // (verificado: max_tokens=10 → content "" e finish_reason "length").
        // 500 era apertado para reposta de atendimento + raciocínio.
        max_tokens: 1000,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        timeout: 30_000,
      },
    );

    const content = response.data.choices[0]?.message?.content?.trim() || '';
    return stripThinkingTags(content);
  }

  /**
   * Tenta o próximo modelo da lista. Retorna true se há fallback disponível.
   */
  advanceModel(): { switched: boolean; previous: string; current: string } {
    const previous = this.activeModel;
    if (this.activeIndex + 1 >= this.models.length) {
      return { switched: false, previous, current: previous };
    }
    this.activeIndex++;
    return { switched: true, previous, current: this.activeModel };
  }
}
