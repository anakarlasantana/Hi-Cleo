import { timingSafeEqual } from 'node:crypto';
import { env } from '../../shared/config/env.js';
import type { Logger } from '../../shared/logger/logger.js';
import type { MessagingPort, ConnectionStatus } from '../evolution/evolution.port.js';

export interface EstadoDaConexao {
  state: ConnectionStatus;
  /**
   * Número configurado para a Cleo (`SECRETARY_PHONE`).
   *
   * É o número ESPERADO, não um valor lido da Evolution: a instância `secretary`
   * não tem linha em `whatsapp_sessions` (ela não pertence a nenhum usuário, por
   * desenho). Expor como "esperado" evita a leitura errada de que o sistema
   * confirmou o número pareado.
   */
  numeroEsperado: string;
  conectado: boolean;
}

export interface QrDaConexao extends EstadoDaConexao {
  /** base64 do QR. `null` quando já conectado ou quando a Evolution não devolveu. */
  qrCode: string | null;
}

/**
 * Conexão da instância `secretary` (a Cleo) sem túnel SSH — DEPLOY-007.
 *
 * POR QUE existe: conectar a Cleo exigia `ssh -L 8080:<ip-do-container>:8080`
 * + login no Evolution Manager. No caminho, a API Key foi copiada do `.env`
 * local em vez do servidor ("invalid credentials") e o IP do container mudava a
 * cada recriação. Não havia nenhum caminho no produto para o operador.
 *
 * SEGURANÇA (o ponto central): existe **uma** instância acessível —
 * `env.MONITOR_INSTANCE`. Nenhum nome de instância entra por parâmetro, então
 * `user-<id>` e `invite-*` são inalcançáveis **por construção**, não por
 * validação de string que alguém pode esquecer de atualizar.
 */
export class AdminService {
  constructor(
    private messaging: MessagingPort,
    private logger: Logger,
  ) {}

  /**
   * Compara o token em tempo constante.
   *
   * `timingSafeEqual` exige buffers do mesmo tamanho, então comparamos o
   * comprimento antes — isso vaza o *tamanho* do token, não o conteúdo, e é o
   * padrão aceito. O token recebido **nunca** é logado.
   */
  tokenValido(recebido?: string | null): boolean {
    // Sem ADMIN_TOKEN configurado a rota não existe: não há fallback permissivo.
    if (!env.ADMIN_TOKEN) return false;
    if (!recebido) return false;

    const esperado = Buffer.from(env.ADMIN_TOKEN, 'utf8');
    const atual = Buffer.from(recebido, 'utf8');
    if (esperado.length !== atual.length) return false;

    return timingSafeEqual(esperado, atual);
  }

  /** Estado atual da Cleo. Nunca lança: erro da Evolution vira `close`. */
  async estado(): Promise<EstadoDaConexao> {
    const estado = await this.lerEstado();
    return {
      state: estado,
      numeroEsperado: env.SECRETARY_PHONE,
      conectado: estado === 'open',
    };
  }

  /**
   * QR + estado.
   *
   * Já conectado → não busca QR (a Evolution responderia 400 e poluiria o log).
   * O `qrCode` **nunca** é logado nem devolvido em mensagem de erro (CA-7): é um
   * artefato de pareamento, e log dele equivale a publicar a sessão.
   */
  async qr(): Promise<QrDaConexao> {
    const state = await this.lerEstado();
    const base = {
      state,
      numeroEsperado: env.SECRETARY_PHONE,
      conectado: state === 'open',
    };

    if (state === 'open') {
      return { ...base, qrCode: null };
    }

    try {
      const qrCode = await this.messaging.getQrCode(env.MONITOR_INSTANCE);
      return { ...base, qrCode: qrCode || null };
    } catch (error: any) {
      // Só a mensagem, nunca o corpo da resposta (que pode conter o QR).
      this.logger.warn(
        { err: error?.message, instance: env.MONITOR_INSTANCE },
        'falha ao obter QR da Cleo',
      );
      return { ...base, qrCode: null };
    }
  }

  private async lerEstado(): Promise<ConnectionStatus> {
    try {
      const estado = await this.messaging.getStatus(env.MONITOR_INSTANCE);
      return estado;
    } catch (error: any) {
      this.logger.warn(
        { err: error?.message, instance: env.MONITOR_INSTANCE },
        'falha ao ler estado da Cleo — assumindo close',
      );
      return 'close';
    }
  }
}
