import { CronJob } from 'cron';
import type { MessagingPort, ConnectionStatus } from '../evolution/evolution.port.js';
import type { Logger } from '../../shared/logger/logger.js';
import type { SessionRepository } from '../webhooks/webhooks.port.js';

export interface ConnectionMonitorDeps {
  messaging: MessagingPort;
  logger: Logger;
  instanceName: string;
  adminPhone?: string;
  sessionRepo?: SessionRepository;
  userRepo?: { findById(id: string): Promise<{ id: string; phone: string | null; name: string | null } | null> };
  /** Usado para montar o link de reconexao COM o codigo (ver connectUrl abaixo). */
  activationCodeRepo?: { findByUserId(userId: string): Promise<{ code: string } | null> };
}

export interface ConnectionMonitorState {
  lastKnownStatus: ConnectionStatus | null;
  isFirstCheck: boolean;
}

export function checkConnection(
  deps: ConnectionMonitorDeps,
  state: ConnectionMonitorState,
  currentStatus: ConnectionStatus
): { newState: ConnectionMonitorState; alert?: string } {
  const { instanceName } = deps;
  const timestamp = new Date().toLocaleString('pt-BR');

  // Primeira verificação: registrar estado sem alertar
  if (state.isFirstCheck) {
    return {
      newState: { lastKnownStatus: currentStatus, isFirstCheck: false },
    };
  }

  const prev = state.lastKnownStatus;

  // Transição para desconectado
  if (prev === 'open' && (currentStatus === 'close' || currentStatus === 'connecting')) {
    return {
      newState: { lastKnownStatus: currentStatus, isFirstCheck: false },
      alert: `⚠️ *ALERTA:* A instância "${instanceName}" desconectou do WhatsApp às ${timestamp}. Verifique a conexão.`,
    };
  }

  // Transição para reconectado
  if ((prev === 'close' || prev === 'connecting') && currentStatus === 'open') {
    return {
      newState: { lastKnownStatus: currentStatus, isFirstCheck: false },
      alert: `✅ *RECUPERADO:* A instância "${instanceName}" reconectou ao WhatsApp às ${timestamp}.`,
    };
  }

  // Sem mudança relevante
  return {
    newState: { lastKnownStatus: currentStatus, isFirstCheck: false },
  };
}

/**
 * Decide o que fazer com o status de uma sessão.
 *
 * POR QUE existe uma reconciliação e não só o "marcar queda": em 05/12/2026 a
 * sessão da dona ficou `disconnected` no banco enquanto a Evolution dizia
 * `open` (o webhook `connection.update:open` se perdeu num restart do backend).
 * Como `findByInstance` só aceita `status='active'`, o processor descartava
 * TODA mensagem de cliente em silêncio -- o produto parava de atender e nada
 * no log dizia isso.
 *
 * Regra: a Evolution é a fonte da verdade. Divergência é corrigida nos dois
 * sentidos, e a correção é logada.
 */
export function decidirReconciliacao(
  statusEvolucao: string,
  statusBanco: string,
): 'reativar' | 'desconectar' | 'nada' {
  const aberta = statusEvolucao === 'open';
  const ativaNoBanco = statusBanco === 'active';

  if (aberta && !ativaNoBanco) return 'reativar';
  if (!aberta && ativaNoBanco) return 'desconectar';
  return 'nada';
}

export function startConnectionMonitor(deps: ConnectionMonitorDeps): CronJob {
  const { messaging, logger, instanceName, adminPhone } = deps;
  const log = logger.child({ module: 'monitor', instance: instanceName });

  let state: ConnectionMonitorState = { lastKnownStatus: null, isFirstCheck: true };

  const job = new CronJob('*/5 * * * *', async () => {
    const startTime = Date.now();

    try {
      // 1. Verificar instância principal (secretária)
      const currentStatus = await messaging.getStatus(instanceName);
      const result = checkConnection(deps, state, currentStatus);

      log.info(
        { previousState: state.lastKnownStatus, currentState: currentStatus, durationMs: Date.now() - startTime },
        'verificação de conexão'
      );

      state = result.newState;

      if (result.alert && adminPhone) {
        await messaging.sendText({ instance: instanceName, to: adminPhone, text: result.alert });
        log.warn({ alert: result.alert }, 'alerta de conexão enviado');
      }

      // 2. Verificar sessões dos usuários e notificar se desconectaram
      if (deps.sessionRepo && deps.userRepo) {
        await checkUserSessions(deps, log);
      }
    } catch (error: any) {
      // Mesmo cuidado do loop de sessões: erro HTTP da Evolution vira log
      // compacto (status + message) em vez do AxiosError inteiro a cada ciclo.
      const status = error?.response?.status;
      if (typeof status === 'number') {
        log.error({ status, message: error?.message, durationMs: Date.now() - startTime }, 'falha ao verificar conexão');
      } else {
        log.error({ err: error, durationMs: Date.now() - startTime }, 'falha ao verificar conexão');
      }
    }
  });

  job.start();

  // Verificação imediata na inicialização
  (async () => {
    try {
      const currentStatus = await messaging.getStatus(instanceName);
      state = { lastKnownStatus: currentStatus, isFirstCheck: false };
      log.info({ status: currentStatus }, 'monitor iniciado — estado inicial registrado');
    } catch (error: any) {
      const status = error?.response?.status;
      if (typeof status === 'number') {
        log.error({ status, message: error?.message }, 'falha na verificação inicial');
      } else {
        log.error({ err: error }, 'falha na verificação inicial');
      }
    }
  })();

  return job;
}

/**
 * Verifica UMA sessão ativa e reage ao status.
 *
 * Exportada para teste: sessão cuja instância não existe mais na Evolution
 * (404/400) deve ser marcada como desconectada e logada em `warn` — antes caía
 * em `log.error({ err })`, despejando o AxiosError inteiro a cada 5 minutos.
 */
export async function checkUserSession(
  deps: ConnectionMonitorDeps,
  log: any,
  session: { user_id: string; instance_name: string; status?: string },
): Promise<void> {
  const { messaging, instanceName, sessionRepo, userRepo, activationCodeRepo } = deps;
  if (!sessionRepo || !userRepo) return;

  try {
    const status = await messaging.getStatus(session.instance_name);

    // Reconciliação: a Evolution é a fonte da verdade. Se ela diz `open` mas o
    // banco está `disconnected`, reativar -- senão a Cleo fica muda para sempre
    // (findByInstance filtra status='active'). Ver FIX-009.
    const acao = decidirReconciliacao(status, session.status ?? 'active');
    if (acao === 'reativar') {
      await sessionRepo.activateSession({
        userId: session.user_id,
        instanceName: session.instance_name,
      });
      log.warn(
        { userId: session.user_id, instance: session.instance_name, status },
        'sessao estava dessincronizada (banco=disconnected, evolution=open) — reativada',
      );
      return;
    }

    if (status !== 'close') return;

    // Sessão desconectou — notificar o usuário e marcar no banco
    const user = await userRepo.findById(session.user_id);
    if (!user || !user.phone) return;

    await sessionRepo.markDisconnected(session.instance_name);

    // O link precisa do `?code=`: /conectar sem código mostra "Código de
    // ativação não encontrado" e o usuário não chega ao QR para reconectar.
    const activationCode = await activationCodeRepo?.findByUserId(session.user_id);
    const connectUrl = activationCode
      ? `${process.env.SITE_URL || ''}/conectar?code=${encodeURIComponent(activationCode.code)}`
      : `${process.env.SITE_URL || ''}/conectar`;

    await messaging.sendText({
      instance: instanceName,
      to: user.phone,
      text: `⚠️ *Atenção, ${user.name || 'parceiro(a)'}!*\n\nSua conexão com o WhatsApp caiu. Enquanto estiver desconectado(a), não consigo receber as mensagens dos seus clientes.\n\nNossa equipe já está ciente e trabalhando nisso. Se demorar, você pode reconectar manualmente pelo link:\n\n🔗 ${connectUrl}\n\nSe precisar de ajuda, entre em contato com o suporte. 🙏`,
    });

    log.warn({ userId: session.user_id, instance: session.instance_name }, 'sessão de usuário desconectada — notificação enviada');
  } catch (error: any) {
    const status = error?.response?.status;

    // 404/400 = a instância não existe (mais) na Evolution — caso típico de
    // sessão órfã de teste (instance_name 'test-e2e') ou de conexão removida
    // por fora. Não é falha do monitor: marca como desconectada e loga compacto.
    if (status === 404 || status === 400) {
      try {
        await sessionRepo.markDisconnected(session.instance_name);
      } catch { /* melhor esforço: o log abaixo já sinaliza o problema */ }

      log.warn(
        { instance: session.instance_name, status },
        'instância não existe na Evolution — sessão marcada como desconectada',
      );
      return;
    }

    // Erro de rede/5xx: mantém o stack (err), mas sem o dump gigante do axios
    if (typeof status === 'number') {
      log.error({ instance: session.instance_name, status }, 'erro ao verificar sessão de usuário');
    } else {
      log.error({ err: error, instance: session.instance_name }, 'erro ao verificar sessão de usuário');
    }
  }
}

/**
 * Verifica todas as sessões ativas dos usuários.
 * Se alguma desconectou, notifica o usuário via WhatsApp (instância da secretária)
 * e marca a sessão como desconectada no banco.
 */
async function checkUserSessions(deps: ConnectionMonitorDeps, log: any): Promise<void> {
  const { sessionRepo, userRepo } = deps;
  if (!sessionRepo || !userRepo) return;

  // TODAS as sessoes, nao apenas as ativas.
  //
  // POR QUE: uma sessao marcada `disconnected` por engano (webhook perdido
  // durante restart do backend) e invisivel para `listActiveSessions()` -- o
  // monitor nunca a revisita e ela fica morta para sempre, com o processor
  // descartando toda mensagem de cliente (`if (!session) return`, FIX-009).
  const sessoes = sessionRepo.listAllSessions
    ? await sessionRepo.listAllSessions()
    : (await sessionRepo.listActiveSessions()).map((s: any) => ({ ...s, status: 'active' }));

  let reativadas = 0;
  let verificadas = 0;

  for (const session of sessoes) {
    verificadas += 1;
    const antes = session.status;
    await checkUserSession(deps, log, session);
    if (antes !== 'active') reativadas += 1;
  }

  log.info({ verificadas, reativadas }, 'reconciliacao de sessoes');
}
