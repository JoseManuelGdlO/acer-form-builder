import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import type { Transaction } from 'sequelize';
import sequelize from '../config/database';
import { config } from '../config/env';
import { BotBehavior, BotQuestionLog, ClientMessage, Client, Conversations, FAQ } from '../models';
import {
  HANDOFF_NOTICE,
  clampResponseDelay,
  decideBotReply,
  fold,
  resolveTurnReply,
} from '../services/botReplyPolicy';
import { createCompanyNotification } from './notifications.controller';
import { AuthRequest } from '../middleware/auth.middleware';
import { hasPermission, canAccessClientRecord } from '../authorization/policies';
import { MessageBusinessError } from '../errors/MessageBusinessError';
import {
  findActiveWhatsappIntegrationByCompanyId,
  whatsappIntegrationToGraphContext,
} from '../services/whatsappIntegration.service';
import { sendWhatsappInitialTemplate, sendWhatsappTextMessage } from '../services/whatsappGraph.service';
import {
  phoneConversationState,
  recordConversationMessage,
  setConversationPaused,
} from '../services/conversationsPersistence.service';
import { SANDBOX_PHONE, isSandboxPhone } from '../services/botSandbox';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

/** Mensaje guardado cuando solo se envía plantilla (ventana de 24h cerrada); el texto libre del agente no se envía ni se persiste. */
const WHATSAPP_TEMPLATE_WINDOW_NOTICE =
  'Se mandó una plantilla para abrir la conversación. Por favor espera a que el cliente conteste para poder empezar a hablar con él.';

const normalizePhoneForWhatsapp = (phone: string): string => {
  const normalized = phone.replace(/\D/g, '');
  return normalized || phone.trim();
};

const normalizePhoneDigits = (phone: string): string => phone.replace(/\D/g, '');

const createInternalMessage = async ({
  companyId,
  clientId,
  content,
  sender,
  senderId,
  transaction,
}: {
  companyId: string;
  clientId: string;
  content: string;
  sender: 'user' | 'client';
  senderId?: string;
  transaction?: Transaction;
}) => {
  return ClientMessage.create(
    {
      companyId,
      clientId,
      content,
      sender,
      senderId: sender === 'user' ? senderId : undefined,
    },
    transaction ? { transaction } : undefined
  );
};

export const getClientMessages = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { clientId } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const client = await Client.findOne({ where: { id: clientId, companyId } });
    if (!client) {
      res.status(404).json({ error: 'Client not found' });
      return;
    }
    if (!hasPermission(req.user?.permissions, 'client_messages.view') || !canAccessClientRecord(req, client)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const messages = await ClientMessage.findAll({
      where: { clientId },
      order: [['created_at', 'ASC']],
    });

    res.json(messages);
  } catch (error) {
    console.error('Get client messages error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const findPrimaryClientsMatchingPhoneDigits = async (
  companyId: string,
  phoneDigits: string
): Promise<Client[]> => {
  if (!phoneDigits) return [];
  const candidateClients = await Client.findAll({
    where: {
      parentClientId: null,
      companyId,
    },
    attributes: ['id', 'name', 'phone', 'companyId'],
  });
  return candidateClients.filter((client) => {
    const clientPhone = typeof client.phone === 'string' ? client.phone : '';
    if (!clientPhone) return false;
    return normalizePhoneDigits(clientPhone) === phoneDigits;
  });
};

/** Texto corto para la API cuando el bridge no manda `error` ni `message`. */
const bridgeFailureMessage = (raw: string): string => {
  const fallback = 'No se pudo enviar el mensaje por el bridge.';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const data = JSON.parse(trimmed) as { error?: unknown; message?: unknown };
    if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
    if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  } catch {
    // cuerpo no JSON: se recorta abajo
  }
  return trimmed.slice(0, 300);
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function notifyConversationHelp(companyId: string, phone: string, client: Client | null) {
  try {
    await createCompanyNotification({
      companyId,
      type: 'conversation_help',
      title: 'Cliente pidió asesor o soporte',
      message: client
        ? `${client.name} pidió hablar con una persona.`
        : `El teléfono ${phone} pidió hablar con una persona.`,
      actionUrl: client ? `/?view=clients&clientId=${encodeURIComponent(client.id)}` : null,
      data: {
        type: 'conversation_help',
        clientId: client?.id ?? null,
        phone,
        conversationId: client?.id ?? null,
      },
      audiencePermission: 'client_messages.create',
    });
  } catch (error) {
    console.error('notifyConversationHelp:', error);
  }
}

function respondAfterSend(
  res: Response,
  decision: { halt?: boolean; code?: 'BOT_INACTIVE' | 'BOT_TEST_MODE' | 'BOT_PAUSED' },
  body: unknown
) {
  if (!decision.halt) {
    res.status(201).json(body);
    return;
  }
  // 422 para que n8n no siga el trámite después del aviso.
  res.status(422).json({
    skipped: true,
    sent: true,
    error:
      decision.code === 'BOT_PAUSED'
        ? 'La conversación pasó a una persona.'
        : decision.code === 'BOT_TEST_MODE'
          ? 'El bot está en modo de prueba y este teléfono no está en la lista.'
          : 'El bot está inactivo.',
    code: decision.code,
  });
}

/** n8n: reenvía el texto al bridge (sin ventana 24h) y persiste como addChat (`from: bot`). Opcional ClientMessage si hay un solo titular con ese teléfono. */
export const sendAndAddToChat = [
  body('phone').isString().notEmpty().withMessage('phone is required'),
  body('mensaje').isString().notEmpty().withMessage('mensaje is required'),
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

      const phone = req.body.phone as string;
      const mensaje = req.body.mensaje as string;
      const messageId = req.body.messageId;

      const sandbox = isSandboxPhone(phone);
      const conversationPhone = sandbox ? SANDBOX_PHONE : phone;
      const state = await phoneConversationState(companyId, conversationPhone);
      if (state.paused) {
        res.status(422).json({
          skipped: true,
          error: 'La conversación está en pausa. Responde una persona.',
          code: 'BOT_PAUSED',
        });
        return;
      }

      const bot = await BotBehavior.findOne({ where: { companyId } });
      let decision = sandbox
        ? { send: true, mensaje, halt: false as boolean | undefined, code: undefined as 'BOT_PAUSED' | undefined }
        : decideBotReply({
            mode: bot?.mode,
            isActive: bot?.isActive,
            testPhones: bot?.testPhones ?? '',
            phone,
            mensaje,
            fallbackMessage: bot?.fallbackMessage ?? '',
            unavailableMessage: bot?.unavailableMessage ?? '',
            sendUnavailableMessage: bot?.sendUnavailableMessage !== false,
          });
      if (!decision.send) {
        res.status(422).json({
          skipped: true,
          error:
            decision.code === 'BOT_TEST_MODE'
              ? 'El bot está en modo de prueba y este teléfono no está en la lista.'
              : 'El bot está inactivo.',
          code: decision.code,
        });
        return;
      }
      let outgoing = decision.mensaje;
      let followUp = '';
      if (!decision.halt) {
        const supportFaqs = await FAQ.findAll({
          where: { companyId, isActive: true, isSupport: true },
          attributes: ['question', 'isSupport', 'isActive'],
        });
        const turn = resolveTurnReply({
          lastUserText: state.lastUserText,
          llmMensaje: outgoing,
          greeting: bot?.greeting ?? '',
          advisorPhrases: bot?.advisorPhrases ?? '',
          handoffMessage: bot?.handoffMessage ?? HANDOFF_NOTICE,
          hasBotMessage: state.hasBotMessage,
          supportPhrases: bot?.supportPhrases ?? '',
          unknownMessage: bot?.unknownMessage ?? '',
          helpHint: bot?.helpHint ?? '',
          lastBotText: state.lastBotText,
          fallbackMessage: bot?.fallbackMessage ?? '',
          supportFaqs: supportFaqs.map((faq) => ({
            question: faq.question,
            isSupport: faq.isSupport,
            isActive: faq.isActive,
          })),
        });
        outgoing = turn.mensaje;
        followUp = turn.followUp?.trim() ?? '';
        if (turn.outcome === 'unknown' || turn.outcome === 'handoff') {
          const question = state.lastUserText.trim();
          if (question) {
            try {
              await BotQuestionLog.create({
                companyId,
                phone: conversationPhone,
                mensaje: question,
                folded: fold(question).slice(0, 500),
                outcome: turn.outcome,
              });
            } catch (error) {
              console.error('No se pudo guardar la pregunta del bot:', {
                companyId,
                phone: conversationPhone,
                outcome: turn.outcome,
                error,
              });
            }
          }
        }
        if (turn.handoff) {
          await setConversationPaused(companyId, conversationPhone, true);
          decision = { ...decision, halt: true, mensaje: outgoing, code: 'BOT_PAUSED' };
        }
      }

      const delayMs = clampResponseDelay(bot?.responseDelay ?? 0);
      if (delayMs > 0) await sleep(delayMs);

      const replies = followUp ? [outgoing, followUp] : [outgoing];

      if (sandbox) {
        let record = await recordConversationMessage({
          companyId,
          phone: SANDBOX_PHONE,
          mensaje: replies[0],
          from: 'bot',
        });
        for (const text of replies.slice(1)) {
          record = await recordConversationMessage({
            companyId,
            phone: SANDBOX_PHONE,
            mensaje: text,
            from: 'bot',
          });
        }
        if (decision.halt && decision.code === 'BOT_PAUSED') {
          await notifyConversationHelp(companyId, SANDBOX_PHONE, null);
          respondAfterSend(res, decision, { ...record.get({ plain: true }), sandbox: true });
          return;
        }
        res.status(201).json({ ...record.get({ plain: true }), sandbox: true });
        return;
      }

      const phoneDigits = normalizePhoneDigits(phone);
      const matchedClients = await findPrimaryClientsMatchingPhoneDigits(companyId, phoneDigits);
      if (matchedClients.length > 1) {
        res.status(409).json({
          error: 'Varios clientes titulares comparten este teléfono; usa POST /api/messages/clients/:clientId con el cliente concreto.',
          code: 'MULTIPLE_CLIENTS_MATCH_PHONE',
        });
        return;
      }

      const { apiToken, baseUrl, phoneNumberId } = config.bridge;
      if (!apiToken || !baseUrl || !phoneNumberId) {
        res.status(500).json({
          error: 'Falta configuración del bridge de WhatsApp.',
          code: 'BRIDGE_CONFIG_MISSING',
        });
        return;
      }

      for (let i = 0; i < replies.length; i++) {
        const bridgeBody: {
          phoneNumberId: string;
          to: string;
          text: string;
          messageId?: string;
        } = {
          phoneNumberId,
          to: phone,
          text: replies[i],
        };
        if (i === 0 && typeof messageId === 'string' && messageId !== '') {
          bridgeBody.messageId = messageId;
        }

        let bridgeResponse: globalThis.Response;
        try {
          bridgeResponse = await fetch(`${baseUrl}/api/whatsapp/send`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(bridgeBody),
          });
        } catch (networkErr) {
          console.error('sendAndAddToChat bridge network error:', networkErr, bridgeBody);
          res.status(502).json({
            error: 'No se pudo contactar el bridge de WhatsApp.',
            code: 'BRIDGE_SEND_FAILED',
          });
          return;
        }

        if (!bridgeResponse.ok) {
          const raw = await bridgeResponse.text();
          console.error('sendAndAddToChat bridge error:', bridgeResponse.status, raw, bridgeBody);
          const status = bridgeResponse.status >= 400 && bridgeResponse.status < 500 ? bridgeResponse.status : 502;
          res.status(status).json({
            error: bridgeFailureMessage(raw),
            code: 'BRIDGE_SEND_FAILED',
          });
          return;
        }
      }

      const singleClient = matchedClients.length === 1 ? matchedClients[0] : null;

      if (singleClient) {
        const t = await sequelize.transaction();
        try {
          let record = await recordConversationMessage({
            companyId,
            phone,
            mensaje: replies[0],
            from: 'bot',
            transaction: t,
          });
          let clientMessage = await createInternalMessage({
            companyId,
            clientId: singleClient.id,
            content: replies[0],
            sender: 'user',
            senderId: req.user?.id,
            transaction: t,
          });
          for (const text of replies.slice(1)) {
            record = await recordConversationMessage({
              companyId,
              phone,
              mensaje: text,
              from: 'bot',
              transaction: t,
            });
            clientMessage = await createInternalMessage({
              companyId,
              clientId: singleClient.id,
              content: text,
              sender: 'user',
              senderId: req.user?.id,
              transaction: t,
            });
          }
          await t.commit();
          if (decision.halt && decision.code === 'BOT_PAUSED') {
            await notifyConversationHelp(companyId, phone, singleClient);
          }
          respondAfterSend(res, decision, {
            ...record.get({ plain: true }),
            clientMessage: clientMessage.get({ plain: true }),
          });
        } catch (persistErr) {
          await t.rollback();
          throw persistErr;
        }
      } else {
        let record = await recordConversationMessage({
          companyId,
          phone,
          mensaje: replies[0],
          from: 'bot',
        });
        for (const text of replies.slice(1)) {
          record = await recordConversationMessage({
            companyId,
            phone,
            mensaje: text,
            from: 'bot',
          });
        }
        if (decision.halt && decision.code === 'BOT_PAUSED') {
          await notifyConversationHelp(companyId, phone, null);
        }
        respondAfterSend(res, decision, record.get({ plain: true }));
      }
    } catch (error) {
      if (error instanceof MessageBusinessError) {
        res.status(error.status).json({
          error: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      console.error('sendAndAddToChat error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const createMessage = [
  body('content').notEmpty().withMessage('Content is required'),
  body('sender').isIn(['user', 'client']).withMessage('Invalid sender'),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { clientId } = req.params;
      const { content, sender } = req.body;
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const client = await Client.findOne({ where: { id: clientId, companyId } });
      if (!client) {
        res.status(404).json({ error: 'Client not found' });
        return;
      }
      if (!hasPermission(req.user?.permissions, 'client_messages.create') || !canAccessClientRecord(req, client)) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      if (sender !== 'user') {
        const message = await createInternalMessage({
          companyId,
          clientId,
          content,
          sender,
          senderId: req.user?.id,
        });
        res.status(201).json(message);
        return;
      }

      const clientPhone = (client.phone || '').trim();
      if (!clientPhone) {
        const message = await createInternalMessage({
          companyId,
          clientId,
          content,
          sender,
          senderId: req.user?.id,
        });
        res.status(422).json({
          error: 'El cliente no tiene teléfono registrado para enviar WhatsApp.',
          code: 'CLIENT_PHONE_REQUIRED',
          message,
        });
        return;
      }

      const lastUserConversation = await Conversations.findOne({
        where: { phone: clientPhone, from: 'usuario', companyId },
        order: [['created_at', 'DESC']],
      });

      const lastUserMessageAt = lastUserConversation ? new Date(lastUserConversation.createdAt) : null;
      const isWindowExpired = lastUserMessageAt
        ? Date.now() - lastUserMessageAt.getTime() >= TWENTY_FOUR_HOURS_MS
        : false;
      const normalizedPhone = normalizePhoneForWhatsapp(clientPhone);
      const shouldUseTemplateFallback = !lastUserConversation || isWindowExpired;

      const integration = await findActiveWhatsappIntegrationByCompanyId(companyId);
      if (!integration) {
        throw new MessageBusinessError(
          422,
          'WHATSAPP_INTEGRATION_NOT_CONFIGURED',
          'No hay integración de WhatsApp activa para esta compañía. Solicita a un administrador que inserte los datos en la base de datos (tabla whatsapp_integrations).'
        );
      }
      const graphCtx = whatsappIntegrationToGraphContext(integration);

      if (shouldUseTemplateFallback) {
        await sendWhatsappInitialTemplate(graphCtx, normalizedPhone);
        const t = await sequelize.transaction();
        try {
          await recordConversationMessage({
            companyId,
            phone: clientPhone,
            mensaje: WHATSAPP_TEMPLATE_WINDOW_NOTICE,
            from: 'bot',
            transaction: t,
          });
          const message = await createInternalMessage({
            companyId,
            clientId,
            content: WHATSAPP_TEMPLATE_WINDOW_NOTICE,
            sender,
            senderId: req.user?.id,
            transaction: t,
          });
          await t.commit();
          res.status(201).json({
            ...message.get({ plain: true }),
            onlyTemplateSent: true,
          });
        } catch (persistErr) {
          await t.rollback();
          throw persistErr;
        }
        return;
      }

      await sendWhatsappTextMessage(graphCtx, normalizedPhone, content);

      const t = await sequelize.transaction();
      try {
        await recordConversationMessage({
          companyId,
          phone: clientPhone,
          mensaje: content,
          from: 'bot',
          transaction: t,
        });
        const message = await createInternalMessage({
          companyId,
          clientId,
          content,
          sender,
          senderId: req.user?.id,
          transaction: t,
        });
        await t.commit();
        res.status(201).json(message);
      } catch (persistErr) {
        await t.rollback();
        throw persistErr;
      }
    } catch (error) {
      if (error instanceof MessageBusinessError) {
        res.status(error.status).json({
          error: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      console.error('Create message error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const deleteMessage = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const message = await ClientMessage.findOne({ where: { id, companyId } });

    if (!message) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }

    const client = await Client.findOne({ where: { id: message.clientId, companyId } });
    if (
      !hasPermission(req.user?.permissions, 'client_messages.delete') ||
      !client ||
      !canAccessClientRecord(req, client)
    ) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    await message.destroy();
    res.json({ message: 'Message deleted successfully' });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
