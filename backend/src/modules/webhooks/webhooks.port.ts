export interface SessionRepository {
  findByInstance(instanceName: string): Promise<{ user_id: string } | null>;
  findByUserId(userId: string): Promise<{ instance_name: string; user_id: string } | null>;
  listActiveSessions(): Promise<Array<{ user_id: string; instance_name: string }>>;
  /**
   * TODAS as sessões, ativas ou não.
   *
   * POR QUE: o monitor so olhava `listActiveSessions()`, então uma sessão que
   * ficou `disconnected` por engano (Webhook perdido durante restart do backend)
   * era INVISÍVEL para a reconciliação -- e `findByInstance` só aceita 'active',
   * então a Cleo parava de processar mensagem de cliente em silêncio.
   */
  listAllSessions(): Promise<Array<{ user_id: string; instance_name: string; status: string }>>;
  /**
   * Marca a instância como conectada e vincula ao usuário.
   * Idempotente: chamado tanto pelo webhook (`connection.update`) quanto pelo
   * SSE do QR Code — o primeiro que chegar grava, o segundo não duplica.
   */
  activateSession(params: { userId: string; instanceName: string }): Promise<void>;
  markDisconnected(instanceName: string): Promise<void>;
}
