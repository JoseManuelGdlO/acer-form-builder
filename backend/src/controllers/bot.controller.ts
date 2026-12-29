import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { BotBehavior, Conversations, FAQ } from '../models';
import { AuthRequest } from '../middleware/auth.middleware';
import sequelizePg, { sequelizeN8nPg } from '../config/database-pg';
import {
  phoneConversationState,
  recordConversationMessage,
  setConversationPaused,
} from '../services/conversationsPersistence.service';
import {
  SANDBOX_PHONE,
  SANDBOX_PHONE_NUMBER_ID,
  sandboxWebhookUrl,
} from '../services/botSandbox';
import {
  DEFAULT_ADVISOR_PHRASES,
  DEFAULT_HELP_HINT,
  DEFAULT_INTENT_QUESTION,
  DEFAULT_SUPPORT_PHRASES,
  DEFAULT_UNKNOWN_MESSAGE,
  HANDOFF_NOTICE,
  resolveTurnReply,
} from '../services/botReplyPolicy';

/** Respuesta estable con camelCase; los tres campos de contacto siempre van en el JSON. */
export function serializeBotBehavior(bot: BotBehavior) {
  const p = bot.get({ plain: true }) as unknown as Record<string, unknown>;
  return {
    id: p.id,
    companyId: p.companyId ?? p.company_id,
    name: p.name,
    greeting: p.greeting,
    personality: p.personality,
    tone: p.tone,
    fallbackMessage: p.fallbackMessage ?? p.fallback_message,
    responseDelay: p.responseDelay ?? p.response_delay,
    isActive: p.isActive ?? p.is_active,
    mode: p.mode === 'inactive' || p.mode === 'test' || p.mode === 'active'
      ? p.mode
      : (p.isActive ?? p.is_active) === false
        ? 'inactive'
        : 'active',
    testPhones: (p.testPhones ?? p.test_phones ?? '') as string,
    unavailableMessage: (p.unavailableMessage ?? p.unavailable_message ?? '') as string,
    sendUnavailableMessage: (p.sendUnavailableMessage ?? p.send_unavailable_message) !== false,
    branchesText: (p.branchesText ?? p.branches_text ?? null) as string | null,
    socialLinks: (p.socialLinks ?? p.social_links ?? null) as string | null,
    contactPhone: (p.contactPhone ?? p.contact_phone ?? null) as string | null,
    advisorPhrases: String(p.advisorPhrases ?? p.advisor_phrases ?? '').trim() || DEFAULT_ADVISOR_PHRASES,
    intentQuestion: String(p.intentQuestion ?? p.intent_question ?? '').trim() || DEFAULT_INTENT_QUESTION,
    handoffMessage: String(p.handoffMessage ?? p.handoff_message ?? '').trim() || HANDOFF_NOTICE,
    supportPhrases: String(p.supportPhrases ?? p.support_phrases ?? '').trim() || DEFAULT_SUPPORT_PHRASES,
    unknownMessage: String(p.unknownMessage ?? p.unknown_message ?? '').trim() || DEFAULT_UNKNOWN_MESSAGE,
    helpHint: String(p.helpHint ?? p.help_hint ?? '').trim() || DEFAULT_HELP_HINT,
    createdAt: p.createdAt ?? p.created_at,
    updatedAt: p.updatedAt ?? p.updated_at,
  };
}

export const getBotBehavior = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    let bot = await BotBehavior.findOne({ where: { companyId } });

    if (!bot) {
      bot = await BotBehavior.create({
        companyId,
        name: 'Asistente Saru',
        greeting: '¡Hola! Soy el asistente virtual de Saru Visas. ¿En qué puedo ayudarte hoy?',
        personality: 'Soy un asistente amable y profesional especializado en trámites de visa y pasaporte. Mi objetivo es ayudar a resolver dudas de manera clara y eficiente.',
        tone: 'professional',
        fallbackMessage: 'Lo siento, no tengo información sobre esa consulta. Por favor, contacta a nuestro equipo de soporte para más ayuda.',
        responseDelay: 500,
        isActive: true,
        mode: 'active',
        testPhones: null,
        branchesText: null,
        socialLinks: null,
        contactPhone: null,
      });
    }

    res.json(serializeBotBehavior(bot));
  } catch (error) {
    console.error('Get bot behavior error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateBotBehavior = [
  body('name').optional().notEmpty(),
  body('greeting').optional().notEmpty(),
  body('personality').optional().isString().isLength({ max: 20000 }),
  body('tone').optional().isIn(['formal', 'friendly', 'professional']),
  body('fallbackMessage').optional().notEmpty(),
  body('responseDelay').optional().isInt({ min: 0, max: 5000 }),
  body('isActive').optional().isBoolean(),
  body('mode').optional().isIn(['active', 'inactive', 'test']),
  body('testPhones').optional({ nullable: true }).isString().isLength({ max: 4000 }),
  body('unavailableMessage').optional().isString().isLength({ max: 4000 }),
  body('sendUnavailableMessage').optional().isBoolean(),
  body('branchesText').optional().isString().isLength({ max: 65535 }),
  body('socialLinks').optional().isString().isLength({ max: 65535 }),
  body('contactPhone').optional().isString().isLength({ max: 64 }),
  body('advisorPhrases').optional().isString().isLength({ max: 8000 }),
  body('intentQuestion').optional().isString().isLength({ max: 4000 }),
  body('handoffMessage').optional().isString().isLength({ max: 4000 }),
  body('supportPhrases').optional().isString().isLength({ max: 8000 }),
  body('unknownMessage').optional().isString().isLength({ max: 4000 }),
  body('helpHint').optional().isString().isLength({ max: 4000 }),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      let bot = await BotBehavior.findOne({ where: { companyId } });

      if (!bot) {
        bot = await BotBehavior.create({
          companyId,
          name: 'Asistente Saru',
          greeting: '¡Hola! Soy el asistente virtual de Saru Visas. ¿En qué puedo ayudarte hoy?',
          personality: 'Soy un asistente amable y profesional especializado en trámites de visa y pasaporte.',
          tone: 'professional',
        fallbackMessage: 'Lo siento, no tengo información sobre esa consulta.',
        responseDelay: 500,
        isActive: true,
        mode: 'active',
        testPhones: null,
        branchesText: null,
          socialLinks: null,
          contactPhone: null,
        });
      }

      const patch: Record<string, unknown> = {};
      const fields = [
        'name',
        'greeting',
        'personality',
        'tone',
        'fallbackMessage',
        'responseDelay',
        'branchesText',
        'socialLinks',
        'contactPhone',
        'testPhones',
        'unavailableMessage',
        'sendUnavailableMessage',
        'advisorPhrases',
        'intentQuestion',
        'handoffMessage',
        'supportPhrases',
        'unknownMessage',
        'helpHint',
      ] as const;
      for (const key of fields) {
        if (req.body[key] !== undefined) patch[key] = req.body[key];
      }
      if (req.body.mode === 'active' || req.body.mode === 'inactive' || req.body.mode === 'test') {
        patch.mode = req.body.mode;
        patch.isActive = req.body.mode !== 'inactive';
      } else if (typeof req.body.isActive === 'boolean') {
        patch.isActive = req.body.isActive;
        patch.mode = req.body.isActive ? 'active' : 'inactive';
      }
      await bot.update(patch);
      await bot.reload();
      res.json(serializeBotBehavior(bot));
    } catch (error) {
      console.error('Update bot behavior error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const getSandboxChat = async (req: AuthRequest, res: Response): Promise<void> => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  let rows = await Conversations.findAll({
    where: { companyId, phone: SANDBOX_PHONE },
    order: [['id', 'ASC']],
    limit: 80,
  });
  const firstUser = rows.findIndex((row) => row.from === 'usuario');
  if (firstUser >= 0) {
    const secondUser = rows.findIndex((row, index) => index > firstUser && row.from === 'usuario');
    const end = secondUser === -1 ? rows.length : secondUser;
    const firstTurnBots = rows.filter((row, index) => index > firstUser && index < end && row.from === 'bot');
    const stillFirstTurn = secondUser === -1;
    if (firstTurnBots.length > 2 || (stillFirstTurn && rows.some((row) => row.baja_logica))) {
      if (firstTurnBots.length > 2) {
        await Conversations.destroy({ where: { id: firstTurnBots.slice(2).map((row) => row.id) } });
      }
      if (stillFirstTurn && rows.some((row) => row.baja_logica)) {
        await setConversationPaused(companyId, SANDBOX_PHONE, false);
      }
      rows = await Conversations.findAll({
        where: { companyId, phone: SANDBOX_PHONE },
        order: [['id', 'ASC']],
        limit: 80,
      });
    }
  }
  res.json(rows);
};

export const postSandboxChat = [
  body('text').isString().trim().notEmpty().withMessage('text is required'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const text = String(req.body.text).trim();
    const state = await phoneConversationState(companyId, SANDBOX_PHONE);
    await recordConversationMessage({
      companyId,
      phone: SANDBOX_PHONE,
      mensaje: text,
      from: 'usuario',
    });
    if (state.paused) {
      res.status(202).json({ ok: true, paused: true });
      return;
    }

    const webhook = sandboxWebhookUrl();
    try {
      const response = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId: `wamid.playground.${crypto.randomUUID()}`,
          from: `521${SANDBOX_PHONE}`,
          text,
          phoneNumberId: SANDBOX_PHONE_NUMBER_ID,
          pushName: 'Caja de arena',
        }),
      });
      if (!response.ok) {
        res.status(502).json({ error: 'El flujo de prueba no aceptó el mensaje.' });
        return;
      }
    } catch (error) {
      console.error('Sandbox webhook error:', error);
      res.status(502).json({ error: 'No se pudo hablar con el flujo de prueba.' });
      return;
    }

    if (!state.hasBotMessage) {
      await rewriteSandboxFirstTurn(companyId, text);
    }

    res.status(202).json({ ok: true });
  },
];

async function rewriteSandboxFirstTurn(companyId: string, userText: string) {
  const bot = await BotBehavior.findOne({ where: { companyId } });
  const supportFaqs = await FAQ.findAll({
    where: { companyId, isActive: true, isSupport: true },
    attributes: ['question', 'isSupport', 'isActive'],
  });
  const turn = resolveTurnReply({
    lastUserText: userText,
    llmMensaje: bot?.greeting ?? '',
    greeting: bot?.greeting ?? '',
    advisorPhrases: bot?.advisorPhrases ?? '',
    handoffMessage: bot?.handoffMessage ?? HANDOFF_NOTICE,
    hasBotMessage: false,
    supportPhrases: bot?.supportPhrases ?? '',
    unknownMessage: bot?.unknownMessage ?? '',
    helpHint: bot?.helpHint ?? '',
    supportFaqs: supportFaqs.map((faq) => ({
      question: faq.question,
      isSupport: faq.isSupport,
      isActive: faq.isActive,
    })),
  });
  // shortcut: n8n puede escribir el saludo después de devolver el webhook; GET /sandbox borra el duplicado si llega tarde.
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  let bots = await Conversations.findAll({
    where: { companyId, phone: SANDBOX_PHONE, from: 'bot' },
    order: [['id', 'ASC']],
  });
  for (let i = 0; i < 20 && bots.length === 0; i++) {
    await sleep(200);
    bots = await Conversations.findAll({
      where: { companyId, phone: SANDBOX_PHONE, from: 'bot' },
      order: [['id', 'ASC']],
    });
  }
  const followUp = turn.followUp?.trim() ?? '';
  if (bots[0]) {
    if (bots[0].mensaje !== turn.mensaje) await bots[0].update({ mensaje: turn.mensaje });
  } else {
    await recordConversationMessage({
      companyId,
      phone: SANDBOX_PHONE,
      mensaje: turn.mensaje,
      from: 'bot',
    });
  }
  if (followUp) {
    if (bots[1]) {
      if (bots[1].mensaje !== followUp) await bots[1].update({ mensaje: followUp });
    } else {
      await recordConversationMessage({
        companyId,
        phone: SANDBOX_PHONE,
        mensaje: followUp,
        from: 'bot',
      });
    }
  }
  const extraIds = bots.slice(followUp ? 2 : 1).map((row) => row.id);
  if (extraIds.length) await Conversations.destroy({ where: { id: extraIds } });
  await setConversationPaused(companyId, SANDBOX_PHONE, false);
}

export const deleteSandboxChat = async (req: AuthRequest, res: Response): Promise<void> => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    await Conversations.destroy({ where: { companyId, phone: SANDBOX_PHONE } });
    const stepDelete = {
      replacements: { companyId, phones: [SANDBOX_PHONE, `521${SANDBOX_PHONE}`] },
    };
    const stepSql = 'DELETE FROM steps WHERE company_id = :companyId AND id IN (:phones)';
    await sequelizePg.query(stepSql, stepDelete);
    if (sequelizeN8nPg !== sequelizePg) await sequelizeN8nPg.query(stepSql, stepDelete);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete sandbox chat error:', error);
    res.status(500).json({ error: 'No se pudo reiniciar la caja de arena.' });
  }
};
