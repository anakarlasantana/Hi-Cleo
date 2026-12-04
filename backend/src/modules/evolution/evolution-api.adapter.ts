import axios, { AxiosInstance } from 'axios';
import type { MessagingPort, SendTextOptions, SendMediaOptions, ForwardMessageOptions, CreateInstanceOptions, CreateInstanceResult, ConnectionStatus, WebhookOptions } from './evolution.port.js';

export class EvolutionApiAdapter implements MessagingPort {
  private api: AxiosInstance;

  constructor(baseURL: string, apiKey: string) {
    this.api = axios.create({
      baseURL,
      headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    });
  }

  async sendText({ instance, to, text }: SendTextOptions): Promise<void> {
    await this.api.post(`/message/sendText/${instance}`, { number: to, text });
  }

  async sendMedia({ instance, to, mediaUrl, caption, mediaType, fileName }: SendMediaOptions): Promise<void> {
    await this.api.post(`/message/sendMedia/${instance}`, {
      number: to, mediatype: mediaType, media: mediaUrl, caption: caption || '', fileName: fileName || '',
    });
  }

  async forwardMessage({ instance, to, messageId }: ForwardMessageOptions): Promise<void> {
    await this.api.post(`/chat/forwardMessage/${instance}`, {
      number: to,
      message: { key: { id: messageId } },
    });
  }

  async createInstance(options: CreateInstanceOptions): Promise<CreateInstanceResult> {
    const response = await this.api.post('/instance/create', {
      instanceName: options.name, integration: 'WHATSAPP-BAILEYS', qrcode: true,
      webhook: { url: options.webhookUrl, events: options.webhookEvents || ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'] },
    });
    return { qrCode: response.data.qrcode?.base64 || '' };
  }

  /**
   * Garante que a instância existe. Se ainda não existe, cria já com o webhook
   * configurado (sem webhook a Evolution não avisa quando o WhatsApp conecta e
   * a sessão nunca seria gravada no banco).
   */
  async ensureInstance(options: CreateInstanceOptions): Promise<void> {
    try {
      await this.getStatus(options.name);
      return;
    } catch (error: any) {
      const status = error?.response?.status;
      const isNotFound = status === 404 || status === 400;
      if (!isNotFound) throw error;
    }

    try {
      await this.createInstance(options);
    } catch (error: any) {
      // Corrida: duas requisições simultâneas criando a mesma instância.
      if (error?.response?.status === 409) return;
      throw error;
    }
  }

  /**
   * Estado da conexao da instancia.
   *
   * POR QUE a leitura cobre os dois formatos: a Evolution v2 responde
   * `{ instance: { instanceName, state } }` -- o estado fica ANINHADO. A versao
   * anterior lia `response.data.state` (que e undefined nesse formato) e caia no
   * fallback `|| 'close'`, entao getStatus devolvia 'close' SEMPRE, mesmo com a
   * instancia `open`.
   *
   * Efeito medido em 05/12/2026: o monitor marcava a sessao como `disconnected`
   * a cada 5 minutos; `findByInstance` (que filtra status='active') devolvia null
   * e o processor descartava TODA mensagem de cliente. A Cleo parava de atender
   * e a lista de "sem resposta" aparecia vazia -- sem nenhum erro.
   */
  async getStatus(instance: string): Promise<ConnectionStatus> {
    const response = await this.api.get(`/instance/connectionState/${instance}`);
    const data = response.data ?? {};
    // v2: { instance: { state } } · v1/legado: { state }
    return (data.instance?.state ?? data.state ?? 'close') as ConnectionStatus;
  }

  /**
   * Atualiza o webhook da instância (Evolution API v2).
   *
   * `byEvents: false` = uma URL recebe todos os eventos da lista, igual ao
   * payload usado em `createInstance`. Sem isso, trocar `WEBHOOK_URL` no
   * ambiente não tinha efeito nas instâncias já criadas.
   */
  async setWebhook(instance: string, options: WebhookOptions): Promise<void> {
    await this.api.post(`/webhook/set/${instance}`, {
      webhook: {
        enabled: true,
        url: options.url,
        events: options.events || ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
        byEvents: false,
        base64: false,
      },
    });
  }

  async getQrCode(instance: string): Promise<string> {
    const response = await this.api.get(`/instance/connect/${instance}`);
    return response.data.base64 || '';
  }

  async restart(instance: string): Promise<void> {
    await this.api.post(`/instance/restart/${instance}`);
  }
}
