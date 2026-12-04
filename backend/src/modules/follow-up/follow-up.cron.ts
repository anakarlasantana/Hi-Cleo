import { CronJob } from 'cron';
import { container } from '../../container.js';
import { env } from '../../shared/config/env.js';
import { withinServiceWindow } from '../../shared/utils/owner-notices.js';

/**
 * Remove da lista de leads estagnados o registro cujo telefone e o do PROPRIO dono.
 *
 * POR QUE existe: o dono conversando com a Cleo cria um lead com o numero dele
 * (o lead e necessario para persistir o historico da conversa). Sem este filtro,
 * o alerta de follow-up acusa a dona como "cliente esperando retorno" -- e um
 * aviso que se aprende a ignorar. BUG-013 / FIX-006.
 *
 * Compara em digitos: `+55 85 98708-4847` e `5585987084847` sao o mesmo numero.
 */
export function removerLeadDoDono<T extends { phone?: string | null }>(
  leadsEstagnados: T[],
  telefoneDono?: string | null,
): T[] {
  const dono = (telefoneDono || '').replace(/\D/g, '');
  if (!dono) return leadsEstagnados;
  return leadsEstagnados.filter((lead) => (lead.phone || '').replace(/\D/g, '') !== dono);
}

export function startFollowUpCron(): void {
  const schedule = env.FOLLOWUP_CRON_SCHEDULE;
  const staleHours = env.FOLLOWUP_STALE_HOURS;

  const job = new CronJob(schedule, async () => {
    console.log('[Cron] Verificando follow-ups e leads sem resposta...');

    const { messaging, followUpRepo, messageRepo, userRepo, leadService } = container;

    try {
      const dueFollowUps = await followUpRepo.getDue();
      // Contadores do ciclo: sem eles nao da para distinguir 'nao havia
      // cliente' de 'o cron nao rodou' -- foi o que mascarou o BUG-012
      // (follow_ups = 0 por semanas).
      let leadsVarridos = 0;
      let leadsQualificados = 0;
      let alertasEnviados = 0;

      for (const followUp of dueFollowUps) {
        const user = await userRepo.findById(followUp.user_id);
        if (!user || !user.phone) continue;

        const lastMsg = await messageRepo.getLastMessage(followUp.lead_id);
        const contexto = lastMsg ? ` Última conversa: "${lastMsg.text.slice(0, 50)}..."` : '';

        await messaging.sendText({
          instance: env.MONITOR_INSTANCE,
          to: user.phone,
          text: `🔔 *Lembrete:* Você pediu pra falar com alguém hoje.${contexto}`,
        });
        await followUpRepo.markSent(followUp.id);
      }

      const users = await userRepo.listAll();

      for (const user of users) {
        if (!user.phone) continue;

        leadsVarridos += 1;
        const staleEncontrados = await followUpRepo.checkStaleLeads(user.id, staleHours);

        // FIX-006 / BUG-013: o dono conversando com a Cleo cria um lead com o
        // PROPRIO numero (o lead e necessario para persistir o historico).
        // Sem este filtro, o alerta de follow-up acusa a propria dona como
        // "cliente esperando retorno" -- ruido que treina o usuario a ignorar
        // o aviso. Normaliza em digitos: formatacao do mesmo numero nao fura.
        const staleLeads = removerLeadDoDono(staleEncontrados, user.phone);

        if (staleLeads.length === 0) continue;
        leadsQualificados += staleLeads.length;

        // Guard da janela de 24h do WhatsApp: fora dela a API oficial só aceita
        // template aprovado (texto livre é rejeitado e, em número não oficial, é
        // o padrão que mais derruba conta). 'warn' observa; 'block' segura o envio.
        const ownerLead = await leadService.findOrCreate(user.id, user.phone, user.name || 'Dono');
        const recentes = await messageRepo.getByLead(ownerLead.id, 8);
        const lastInbound = recentes.find((msg: any) => msg.direction === 'inbound');
        const insideWindow = withinServiceWindow(lastInbound?.timestamp);

        if (!insideWindow) {
          const aviso = '[Cron] aviso proativo fora da janela de 24h — exigiria template aprovado';
          if (env.PROACTIVE_WINDOW_GUARD === 'block') {
            console.warn(`${aviso} (envio bloqueado)`, { user: user.id.slice(0, 8) });
            continue;
          }
          console.warn(`${aviso} (enviando em modo warn)`, { user: user.id.slice(0, 8) });
        }

        // Aviso ACIONÁVEL: ensina o comando que a Cleo entende. Antes ela
        // perguntava “quer que eu lembre?” e responder “sim” não fazia nada.
        if (staleLeads.length === 1) {
          await messaging.sendText({
            instance: env.MONITOR_INSTANCE,
            to: user.phone,
            text: `👋 O(a) *${staleLeads[0].name}* tá esperando retorno.\n\nQuer que eu lembre? Responda: "lembra do ${staleLeads[0].name} amanhã"`,
          });
          alertasEnviados += 1;
        } else {
          const list = staleLeads.slice(0, 5).map((l) => `• *${l.name}*`).join('\n');
          await messaging.sendText({
            instance: env.MONITOR_INSTANCE,
            to: user.phone,
            text: `👋 Você tem ${staleLeads.length} clientes esperando retorno:\n\n${list}\n\nQuer lembrar alguém? Responda: "lembra do [nome] amanhã"`,
          });
          alertasEnviados += 1;
        }
      }

      console.log(
        `[Cron] follow-up: varri ${leadsVarridos} dono(s), ${leadsQualificados} lead(s) qualificado(s), ` +
          `${alertasEnviados} alerta(s) enviado(s), ${dueFollowUps.length} lembrete(s) agendado(s)`,
      );
    } catch (error) {
      console.error('[Cron] Erro:', error);
    }
  });

  job.start();
  console.log(`[Cron] Follow-up cron iniciado (schedule: ${schedule}, staleHours: ${staleHours})`);
}
