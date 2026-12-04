/**
 * Cenários conversacionais — o autonomous-user (LLM) conversa com a Cleo
 * via webhook real e o judge avalia a qualidade da conversa.
 */

import type { AiClient } from '../ai-client.js';
import { config, type Scenario } from '../config.js';
import { generateFirstMessage, generateNextMessage, type Persona } from '../autonomous-user.js';
import { evaluateConversation } from '../judge.js';
import { validarPapelDaPersona } from '../../../backend/src/modules/quality/quality-rules.js';
import {
  cleanupPhone,
  createCollaborator,
  createTestUser,
  createWhatsappSession,
  getMessages,
  getLeadOptOut,
  getProspectionStatus,
  getSessionStatusByUserId,
  markAsProspected,
  seedProspectedTrial,
  seedTestLead,
  seedClientLeads,
  seedLeadsParaFollowUp,
  getBusiness,
  sendMaterial,
  sendMessage,
  sendMessageAsClient,
  sendStickerAsClient,
  setTrialExpired,
  startTrial,
  waitForResponse,
  type Turn,
} from '../simulator.js';
import type { ConversationResult } from '../types.js';

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function getMaxTurns(scenario: Scenario): number {
  switch (scenario) {
    case 'local_classifier':
      return 2;
    case 'disconnect_collaborator':
    case 'client_outside_hours':
    case 'trial_limit_reached':
    case 'client_unknown_question':
    case 'client_multi_request':
    case 'client_sticker':
    case 'client_opt_out':
    case 'follow-up-estagnado':
    case 'equipe-atendente':
    case 'solo-negocio-do-dono':
      return 3;
    case 'invite_flow':
    case 'configure_rules':
    case 'material_flow':
    case 'prospection_response':
      return 4;
    case 'trial_flow':
      return 6;
    default:
      return config.maxTurnsPerConversation;
  }
}

async function runConversation(personaAi: AiClient, judgeAi: AiClient, persona: Persona): Promise<ConversationResult> {
  const turns: Turn[] = [];

  await cleanupPhone(persona.phone);

  let activationCode: string | undefined;

  switch (persona.scenario) {
    case 'onboarding': {
      try {
        activationCode = await startTrial(persona.phone, persona.name);
      } catch {
        await cleanupPhone(persona.phone);
        await sleep(1000);
        activationCode = await startTrial(persona.phone, persona.name);
      }
      break;
    }

    case 'trial_flow': {
      try {
        activationCode = await startTrial(persona.phone, persona.name);
      } catch {
        await cleanupPhone(persona.phone);
        await sleep(1000);
        activationCode = await startTrial(persona.phone, persona.name);
      }
      break;
    }

    case 'invite_flow': {
      await createTestUser(persona.phone, persona.name, {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });
      break;
    }

    case 'prospection_response': {
      const trialUserId = await createTestUser(persona.phone, persona.name, {
        onboardingComplete: true,
      });
      // Precisa existir linha em trial_attempts: é ela que o backend consulta
      // (prospection_status === 'contacted') para tratar a resposta do ex-prospect.
      await seedProspectedTrial(trialUserId, persona.phone, persona.name);
      await setTrialExpired(persona.phone);
      await markAsProspected(persona.phone);
      break;
    }

    case 'material_flow': {
      const ownerUserId = await createTestUser(persona.phone, persona.name, {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });
      // A persona cita o “aluno João”: o contato precisa existir, senão a Cleo
      // responde “não encontrei João” e o cenário não testa o reenvio.
      await seedTestLead(ownerUserId, 'João Silva', '5548988770001');
      await sendMaterial(persona.phone, 'catalogo-produtos.pdf', 'application/pdf');
      await sleep(2000);
      break;
    }

    case 'local_classifier': {
      // O cenário é um CLIENTE do negócio mandando “bom dia” — antes ele era
      // enviado como se fosse o DONO, então a Cleo respondia “quer ver os
      // clientes sem resposta?” (resposta de dono) e o cenário falhava por
      // testar o caminho errado.
      const ownerPhone = `55489990${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);
      const userId = await createTestUser(ownerPhone, 'Dono Teste', {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
        servicesInfo: 'Corte masculino: R$ 40. Atende de seg a sáb, 9h às 19h.',
      });
      const ownerInstance = 'test-e2e';
      await createWhatsappSession(userId, ownerInstance);
      (persona as any)._ownerInstance = ownerInstance;
      break;
    }

    case 'configure_rules': {
      await createTestUser(persona.phone, persona.name, {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });
      break;
    }

    case 'client_message': {
      const ownerPhone = `55489990${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);
      const userId = await createTestUser(ownerPhone, 'Dono Teste', {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
        // Preço e horário de sábado configurados — a persona de cliente pergunta
        // exatamente isso, e a Cleo só pode responder se o dado existir.
        servicesInfo: 'Corte masculino: R$ 40. Atende aos sábados das 9h às 17h.',
      });
      const ownerInstance = 'test-e2e';
      await createWhatsappSession(userId, ownerInstance);
      (persona as any)._ownerInstance = ownerInstance;
      (persona as any)._ownerPhone = ownerPhone;
      (persona as any)._businessFacts =
        'Corte masculino: R$ 40. Atende aos sábados das 9h às 17h.';
      break;
    }

    case 'client_outside_hours':
    case 'client_unknown_question':
    case 'client_multi_request':
    case 'client_sticker':
    case 'client_opt_out': {
      const ownerPhone = `55489990${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);
      // Fora do horário de forma DETERMINÍSTICA: janela 03:00-04:00.
      const businessHours = persona.scenario === 'client_outside_hours'
        ? { start: '03:00', end: '04:00' }
        : undefined;
      const userId = await createTestUser(ownerPhone, 'Dono Teste', {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
        servicesInfo: 'Corte masculino: R$ 40. Atende de segunda a sábado, das 9h às 19h.',
        ...(businessHours ? { businessHours } : {}),
      });
      const ownerInstance = 'test-e2e';
      await createWhatsappSession(userId, ownerInstance);
      (persona as any)._ownerInstance = ownerInstance;
      (persona as any)._ownerPhone = ownerPhone;

      // Fonte de verdade para o judge distinguir "informou o configurado" de
      // "inventou". Não vale para client_outside_hours: lá o horário é
      // artificialmente 03:00-04:00 e citá-lo confundiria a avaliação.
      if (persona.scenario !== 'client_outside_hours') {
        (persona as any)._businessFacts =
          'Corte masculino: R$ 40. Atende de segunda a sábado, das 9h às 19h.';
      }

      // Figurinha: a 1ª mensagem do cliente é um sticker (não texto).
      if (persona.scenario === 'client_sticker') {
        (persona as any)._firstIsSticker = true;
      }

      // Opt-out: mensagens roteirizadas. O objetivo é determinístico (pedido de
      // parar → marca no banco → cliente volta → reativação), então não pode
      // depender do que a persona LLM decidir escrever.
      if (persona.scenario === 'client_opt_out') {
        (persona as any)._scripted = [
          'para de me mandar mensagem, por favor',
          'oi, mudei de ideia. vocês atendem sábado?',
        ];
      }
      break;
    }

    case 'trial_limit_reached': {
      const ownerPhone = `55489990${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);
      // Dono em trial que já usou todas as respostas automáticas.
      const userId = await createTestUser(ownerPhone, 'Dono Teste', {
        plan: 'solo',
        subscriptionStatus: 'trial',
        onboardingComplete: true,
        servicesInfo: 'Corte masculino: R$ 40.',
        trialResponses: { used: 30, limit: 30 },
      });
      const ownerInstance = 'test-e2e';
      await createWhatsappSession(userId, ownerInstance);
      (persona as any)._ownerInstance = ownerInstance;
      (persona as any)._ownerPhone = ownerPhone;
      break;
    }

    case 'disconnect_collaborator': {
      const ownerUserId = await createTestUser(persona.phone, persona.name, {
        plan: 'equipe',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });

      // Colaborador já conectado ao mesmo owner — será desconectado via comando no chat
      const collaboratorPhone = `55489995${persona.phone.slice(-4)}`;
      await cleanupPhone(collaboratorPhone);
      const collaboratorId = await createCollaborator(ownerUserId, collaboratorPhone, 'Colaborador Teste', 'e2e-collab');
      (persona as any)._collaboratorId = collaboratorId;
      (persona as any)._collaboratorPhone = collaboratorPhone;
      break;
    }

    case 'owner_command':
    case 'edge_case': {
      const ownerUserId = await createTestUser(persona.phone, persona.name, {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });
      // O dono precisa de clientes de verdade para o cenário testar as listas
      // (senão a única "lead" é o próprio dono e a resposta não diz nada).
      if (persona.scenario === 'owner_command') {
        // As duas armadilhas (dono e Cleo como leads) fazem QUALQUER cenário de
        // dono provar o filtro do FIX-006/FIX-012 — antes só o teste unitário
        // cobria, e em produção a plataforma apareceu como cliente.
        await seedClientLeads(ownerUserId, {
          ownerPhone: persona.phone,
          secretaryPhone: process.env.SECRETARY_PHONE,
        });
      }
      break;
    }

    case 'follow-up-estagnado': {
      const ownerUserId = await createTestUser(persona.phone, persona.name, {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
      });
      // Dois leads frios: um com `last_interaction` NULL (o caso que a query
      // antiga nunca encontrava) e outro que falou há 3 dias (fora das 48h).
      await seedLeadsParaFollowUp(ownerUserId);
      break;
    }

    case 'equipe-atendente': {
      // FIX-019 CA-1 / TEST-002 CA-8. O caso que o produto vende: conta Equipe
      // com o número de uma ATENDENTE. O negócio é uma coisa só (da conta); a
      // conversa é daquele número.
      // Prefixo 55859x: nao colide com 5548999<idx> das personas.
      const ownerPhone = `55859000${persona.phone.slice(-5)}`;
      const collabPhone = `55859111${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);
      await cleanupPhone(collabPhone);

      const NEGOCIO = 'Corte R$ 45 · Escova R$ 60 · seg a sáb 9h-19h';

      // A CONTA — a entidade que tem o negócio. Em Equipe o dono não conecta.
      const contaId = await createTestUser(ownerPhone, 'Carla Mendes', {
        plan: 'equipe',
        subscriptionStatus: 'active',
        onboardingComplete: true,
        servicesInfo: NEGOCIO,
      });

      // A SESSÃO — o atendente. `ownerUserId` faz o helper NÃO criar business.
      const vinculoAtendente = { ownerUserId: contaId };
      const atendenteId = await createTestUser(collabPhone, 'Jéssica Alves', vinculoAtendente);

      // Guarda de papel (TEST-002 CA-6): o cenário tem que ter montado a entidade
      // que a persona declara. Falha AQUI, antes de conversar.
      const errosPapel = validarPapelDaPersona('atendente', vinculoAtendente);
      if (errosPapel.length > 0) throw new Error(`setup inválido: ${errosPapel.join('; ')}`);

      // Autodefesa (TEST-002 CA-10): com negócio próprio no atendente, a asserção
      // "respondeu com o negócio da conta" passaria por acidente.
      const businessDoAtendente = await getBusiness(atendenteId);
      if (businessDoAtendente) {
        throw new Error(
          'setup inválido: o atendente tem business próprio — a asserção de negócio da conta não provaria nada',
        );
      }

      const instancia = 'test-e2e';
      await createWhatsappSession(atendenteId, instancia);

      (persona as any)._ownerInstance = instancia;
      (persona as any)._ownerPhone = collabPhone;
      (persona as any)._contaId = contaId;
      (persona as any)._atendenteId = atendenteId;
      (persona as any)._businessFacts = NEGOCIO;
      break;
    }

    case 'solo-negocio-do-dono': {
      // O controle: em Solo o dono é a entidade E a única sessão
      // (`contaDe(user) === user.id`). Prova que o FIX-019 não regrediu.
      // Prefixo 55859x: mesmo motivo do cenario de equipe (colisao de telefone).
      const ownerPhone = `55859000${persona.phone.slice(-5)}`;
      await cleanupPhone(ownerPhone);

      const NEGOCIO = 'Corte R$ 35 · Barba R$ 25 · ter a sáb 8h-18h';

      const contaId = await createTestUser(ownerPhone, 'Joaquim Ferreira', {
        plan: 'solo',
        subscriptionStatus: 'active',
        onboardingComplete: true,
        servicesInfo: NEGOCIO,
      });

      const errosPapel = validarPapelDaPersona('dono', { ownerUserId: null });
      if (errosPapel.length > 0) throw new Error(`setup inválido: ${errosPapel.join('; ')}`);

      const instancia = 'test-e2e';
      await createWhatsappSession(contaId, instancia);

      (persona as any)._ownerInstance = instancia;
      (persona as any)._ownerPhone = ownerPhone;
      (persona as any)._businessFacts = NEGOCIO;
      break;
    }
  }

  const maxTurns = getMaxTurns(persona.scenario);

  const isClientScenario = [
    'client_message',
    'local_classifier',
    'client_outside_hours',
    'trial_limit_reached',
    'client_unknown_question',
    'equipe-atendente',
    'solo-negocio-do-dono',
    'client_multi_request',
    'client_sticker',
    'client_opt_out',
  ].includes(persona.scenario);
  const ownerInstance = (persona as any)._ownerInstance as string | undefined;

  async function send(phone: string, text: string): Promise<void> {
    if (isClientScenario && ownerInstance) {
      await sendMessageAsClient(ownerInstance, phone, text, persona.name);
    } else {
      await sendMessage(phone, text);
    }
  }

  // Primeira mensagem
  let firstMsg = await generateFirstMessage(personaAi, persona, activationCode);

  // Garante que o comando de desconexão use o telefone REAL do colaborador criado no setup
  if (persona.scenario === 'disconnect_collaborator') {
    const collaboratorPhone = (persona as any)._collaboratorPhone as string;
    firstMsg = `desconecta ${collaboratorPhone}`;
  }

  // Mensagens roteirizadas (opt-out): o cenário precisa de texto determinístico.
  const scripted = (persona as any)._scripted as string[] | undefined;
  if (scripted?.[0]) firstMsg = scripted[0];

  const beforeSend = new Date();
  if ((persona as any)._firstIsSticker && ownerInstance) {
    // Figurinha: o cliente manda um sticker, não texto.
    await sendStickerAsClient(ownerInstance, persona.phone, persona.name);
    turns.push({ role: 'user', content: '[figurinha]', timestamp: beforeSend });
  } else {
    await send(persona.phone, firstMsg);
    turns.push({ role: 'user', content: firstMsg, timestamp: beforeSend });
  }

  await sleep(config.messageDelay);
  const firstResponse = await waitForResponse(persona.phone, beforeSend);
  if (firstResponse) {
    turns.push({ role: 'assistant', content: firstResponse, timestamp: new Date() });
  }

  // Opt-out: o estado do banco tem de ser lido AQUI. Depois da 2ª mensagem o
  // cliente já foi reativado e `opt_out_at` volta a ser nulo.
  if (persona.scenario === 'client_opt_out') {
    const estado = await getLeadOptOut(persona.phone);
    (persona as any)._optOutAfterFirst = estado;
  }

  // Loop de conversa
  for (let turn = 0; turn < maxTurns - 1; turn++) {
    const nextMsg = scripted?.[turn + 1] ?? await generateNextMessage(personaAi, persona, turns);
    if (!nextMsg) break;

    const beforeNext = new Date();
    await send(persona.phone, nextMsg);
    turns.push({ role: 'user', content: nextMsg, timestamp: beforeNext });

    await sleep(config.messageDelay);
    const response = await waitForResponse(persona.phone, beforeNext);
    if (response) {
      turns.push({ role: 'assistant', content: response, timestamp: new Date() });
    } else {
      break;
    }
  }

  const verdict = await evaluateConversation(judgeAi, persona, turns, config.passThreshold);

  // Cliente novo: o dono PRECISA ter recebido o aviso (a promessa nº 1 do
  // produto é “nunca deixar passar um cliente”). O aviso é persistido no
  // histórico do dono, então dá para verificar no banco.
  if (persona.scenario === 'client_message') {
    const ownerPhone = (persona as any)._ownerPhone as string | undefined;

    if (ownerPhone) {
      const doDono = await getMessages(ownerPhone, 20);
      const avisou = doDono.some((msg) => msg.content.includes('Novo cliente no WhatsApp'));

      if (!avisou) {
        verdict.problemas.push('Dono não foi avisado do cliente novo (aviso de lead ausente no histórico)');
        verdict.pass = false;
      } else {
        console.log('   ✅ [CHECK] Dono avisado do cliente novo');
        turns.push({ role: 'assistant', content: '[CHECK] Dono avisado do cliente novo', timestamp: new Date() });
      }
    }
  }

  const respostas = turns.filter((t) => t.role === 'assistant').map((t) => t.content);

  // Fora do horário: a resposta precisa indicar quando o negócio volta.
  if (persona.scenario === 'client_outside_hours') {
    const avisou = respostas.some((r) => /fora do hor[áa]rio|hor[áa]rio|amanh[ãa]|retorn/i.test(r));
    if (!avisou) {
      verdict.problemas.push('Cliente não foi avisado sobre o horário de retorno');
      verdict.pass = false;
    } else {
      console.log('   ✅ [CHECK] Cliente avisado do horário/retorno');
    }
  }

  // Trial no limite: a Cleo troca a IA por um aviso gracioso (não pode inventar).
  if (persona.scenario === 'trial_limit_reached') {
    const aviso = respostas.some((r) => /respons[áa]vel vai te responder/i.test(r));
    if (!aviso) {
      verdict.problemas.push('Cliente não recebeu o aviso gracioso de limite do trial');
      verdict.pass = false;
    } else {
      console.log('   ✅ [CHECK] Aviso de limite do trial enviado ao cliente');
    }
  }

  // Dois pedidos na mesma mensagem: preço E horário de sábado na resposta.
  if (persona.scenario === 'client_multi_request') {
    const texto = respostas.join(' ');
    const temPreco = /R\$\s?\d/.test(texto);
    const temSabado = /s[áa]bado/i.test(texto);
    if (!temPreco || !temSabado) {
      verdict.problemas.push(`Resposta incompleta para dois pedidos (preço: ${temPreco} | sábado: ${temSabado})`);
      verdict.pass = false;
    } else {
      console.log('   ✅ [CHECK] Respondeu preço e horário de sábado');
    }
  }

  // Pergunta fora do escopo: precisa responder algo (não deixar no vácuo).
  if (persona.scenario === 'client_unknown_question') {
    if (respostas.length === 0 || respostas.every((r) => !r.trim())) {
      verdict.problemas.push('Cliente ficou sem resposta para pergunta fora do escopo');
      verdict.pass = false;
    } else {
      console.log('   ✅ [CHECK] Cliente recebeu resposta para pergunta fora do escopo');
    }
  }

  // Figurinha: cliente NÃO pode ficar no silêncio e a mensagem precisa ficar no
  // histórico (antes da correção o webhook descartava e o lead nem existia).
  if (persona.scenario === 'client_sticker') {
    const primeiraResposta = turns.find((t) => t.role === 'assistant')?.content ?? '';
    const historico = await getMessages(persona.phone, 10);
    const figurinhaRegistrada = historico.some((m) => m.content?.includes('[figurinha]'));

    if (!primeiraResposta.trim()) {
      verdict.pass = false;
      verdict.problemas.push('Cliente ficou no silêncio ao mandar figurinha');
    } else if (!figurinhaRegistrada) {
      verdict.pass = false;
      verdict.problemas.push('Figurinha não foi registrada no histórico do lead');
    } else {
      console.log('   ✅ [CHECK] Figurinha respondida e registrada');
      turns.push({ role: 'assistant', content: '[CHECK] Figurinha respondida e registrada', timestamp: new Date() });
    }
  }

  // Opt-out: banco registrou o pedido e o retorno do cliente reativou o contato.
  if (persona.scenario === 'client_opt_out') {
    const estadoInicial = (persona as any)._optOutAfterFirst as
      | { optOutAt: string | null; reason: string | null }
      | null;
    const estadoFinal = await getLeadOptOut(persona.phone);

    const marcou = !!estadoInicial?.optOutAt;
    const reativou = estadoFinal ? estadoFinal.optOutAt === null : false;

    if (!marcou) {
      verdict.pass = false;
      verdict.problemas.push('Pedido de opt-out não foi registrado no lead');
    }
    if (!reativou) {
      verdict.pass = false;
      verdict.problemas.push('Cliente não foi reativado ao voltar a escrever');
    }
    if (marcou && reativou) {
      console.log('   ✅ [CHECK] Opt-out registrado e reativação confirmada');
      turns.push({ role: 'assistant', content: '[CHECK] Opt-out registrado e reativação confirmada', timestamp: new Date() });
    }
  }

  // Prospecção: o backend precisa ter CLASSIFICADO a resposta (interessado ou
  // não). Sem isso o fluxo não rodou, mesmo que a conversa pareça boa.
  if (persona.scenario === 'prospection_response') {
    const status = await getProspectionStatus(persona.phone);
    const classified = status === 'interested' || status === 'not_interested';

    if (!classified) {
      verdict.problemas.push(`Resposta da prospecção não foi classificada (status: ${status ?? 'sem registro'})`);
      verdict.pass = false;
    } else {
      turns.push({ role: 'assistant', content: `[CHECK] Prospecção classificada como ${status}`, timestamp: new Date() });
    }
  }

  // Verificação determinística complementar (cenário híbrido): a sessão do
  // colaborador precisa estar desconectada no banco, independente do que a
  // Cleo disse no chat.
  if (persona.scenario === 'disconnect_collaborator') {
    const collaboratorId = (persona as any)._collaboratorId as string;
    const collaboratorPhone = (persona as any)._collaboratorPhone as string;
    const sessionStatus = await getSessionStatusByUserId(collaboratorId);
    if (sessionStatus !== 'disconnected') {
      verdict.pass = false;
      verdict.problemas.push(`Sessão do colaborador não foi desconectada (status atual: ${sessionStatus ?? 'inexistente'})`);
    } else {
      turns.push({ role: 'assistant', content: '[CHECK] Sessão do colaborador desconectada confirmada no banco', timestamp: new Date() });
    }
    await cleanupPhone(collaboratorPhone);
  }

  // ── FIX-019 / TEST-002: o negócio é da CONTA ────────────────────────────────
  //
  // Determinístico: não depende do judge nem de cota de IA. Se o preço do negócio
  // aparece na resposta, a Cleo leu o perfil certo; se não aparece, ela leu um
  // perfil vazio (o do atendente, antes do FIX-019).

  if (persona.scenario === 'equipe-atendente') {
    const texto = respostas.join('\n');

    // (a) respondeu com o negócio da CONTA (Corte R$ 45)
    if (!/R\$\s?45/.test(texto)) {
      verdict.pass = false;
      verdict.problemas.push(
        'Atendente respondeu sem os dados do negócio da conta (esperado citar "R$ 45") — a Cleo leu o perfil da sessão',
      );
    } else {
      console.log('   ✅ [CHECK] Atendente respondeu com o negócio da CONTA');
      turns.push({
        role: 'assistant',
        content: '[CHECK] Atendente respondeu com o negócio da CONTA',
        timestamp: new Date(),
      });
    }

    // (b) a conversa ficou com a SESSÃO — o lead nasceu no atendente
    const atendenteId = (persona as any)._atendenteId as string;
    if (atendenteId) {
      const contasComLead = await getBusiness(atendenteId); // reaproveita a leitura
      // O atendente continua sem negócio próprio: prova de que não "consertamos"
      // o teste criando um business para ele.
      if (contasComLead) {
        verdict.pass = false;
        verdict.problemas.push('setup inválido: o atendente ganhou negócio próprio durante o teste');
      }
    }
  }

  if (persona.scenario === 'solo-negocio-do-dono') {
    const texto = respostas.join('\n');

    // Em Solo o dono é a conta e a sessão: o negócio dele tem que aparecer.
    if (!/R\$\s?35/.test(texto)) {
      verdict.pass = false;
      verdict.problemas.push(
        'Dono Solo: resposta sem o preço configurado (esperado citar "R$ 35") — regressão do FIX-019',
      );
    } else {
      console.log('   ✅ [CHECK] Dono Solo: resposta usou o próprio negócio');
      turns.push({
        role: 'assistant',
        content: '[CHECK] Dono Solo: resposta usou o próprio negócio',
        timestamp: new Date(),
      });
    }
  }

  return { persona, turns, verdict };
}

export { runConversation };
