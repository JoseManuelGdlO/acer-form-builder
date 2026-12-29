import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { Conversations, Client, BotBehavior } from '../models';
import { AuthRequest } from '../middleware/auth.middleware';
import { hasPermission, canAccessClientRecord } from '../authorization/policies';
import { createCompanyNotification } from './notifications.controller';
import {
  countUserMessages,
  recordConversationMessage,
  setConversationPaused,
} from '../services/conversationsPersistence.service';
import { HANDOFF_NOTICE, RESUME_NOTICE } from '../services/botReplyPolicy';
import { SANDBOX_PHONE, isSandboxPhone } from '../services/botSandbox';
import {
  findActiveWhatsappIntegrationByCompanyId,
  whatsappIntegrationToGraphContext,
} from '../services/whatsappIntegration.service';
import { sendWhatsappTextMessage } from '../services/whatsappGraph.service';
import { logger } from '../utils/logger';

const normalizePhone = (phone: string): string => phone.replace(/\D/g, '');

function chatLog(level: 'info' | 'warn' | 'error', step: string, fields: Record<string, unknown>): void {
  const parts = Object.entries(fields).map(([key, value]) => `${key}=${value ?? ''}`);
  logger[level](`addChat ${step} ${parts.join(' ')}`);
}

async function findPrimaryClientsByPhoneDigits(companyId: string, phoneDigits: string): Promise<Client[]> {
  if (!phoneDigits) return [];
  const candidates = await Client.findAll({
    where: { parentClientId: null, companyId },
    attributes: ['id', 'name', 'phone', 'companyId'],
  });
  return candidates.filter((client) => {
    const clientPhone = typeof client.phone === 'string' ? client.phone : '';
    return clientPhone ? normalizePhone(clientPhone) === phoneDigits : false;
  });
}

const addConv = [
  body('phone').notEmpty().withMessage('phone is required').trim(),
  body('mensaje').notEmpty().withMessage('mensaje is required').trim(),
  body('from')
    .optional()
    .isIn(['usuario', 'bot'])
    .withMessage('from must be "usuario" or "bot"'),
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

      const { phone, mensaje, from: fromBody } = req.body;
      const from = fromBody ?? 'usuario';
      const storedPhone = isSandboxPhone(phone) ? SANDBOX_PHONE : phone;

      if (storedPhone === SANDBOX_PHONE && from === 'usuario') {
        const latest = await Conversations.findOne({
          where: { companyId, phone: SANDBOX_PHONE, from: 'usuario', mensaje, baja_logica: false },
          order: [['id', 'DESC']],
        });
        const age = latest ? Date.now() - new Date(latest.createdAt).getTime() : Infinity;
        if (latest && age < 60_000) {
          res.status(201).json({ ...latest.get({ plain: true }), clientId: null, clientCreated: false });
          return;
        }
      }

      const record = await recordConversationMessage({
        companyId,
        phone: storedPhone,
        mensaje,
        from,
      });

      const incomingPhone = typeof phone === 'string' ? phone.trim() : '';
      const phoneDigits = normalizePhone(incomingPhone);
      let clientId: string | null = null;
      let clientCreated = false;
      let linkedClient: Client | null = null;
      let matched: Client[] = [];

      if (isSandboxPhone(incomingPhone)) {
        // La caja de arena no es un cliente.
      } else if (!phoneDigits) {
        chatLog('error', 'find_client', {
          companyId,
          phone: incomingPhone,
          error: 'phone has no digits',
        });
      } else {
        try {
          matched = await findPrimaryClientsByPhoneDigits(companyId, phoneDigits);
        } catch (findError) {
          const findErr = findError as Error;
          chatLog('error', 'find_client', {
            companyId,
            phone: incomingPhone,
            error: findErr.message,
          });
          throw findError;
        }

        if (matched.length > 1) {
          chatLog('warn', 'find_client', {
            companyId,
            phone: incomingPhone,
            clientId: matched[0].id,
            error: `multiple holders: ${matched.map((client) => client.id).join(',')}`,
          });
        }

        linkedClient = matched[0] ?? null;
        if (!linkedClient) {
          try {
            linkedClient = await Client.create({
              name: `WhatsApp ${phoneDigits}`,
              phone: incomingPhone,
              companyId,
              status: 'pending',
              ...(req.user?.id ? { assignedUserId: req.user.id } : {}),
            });
            clientCreated = true;
          } catch (createError) {
            const createErr = createError as Error;
            chatLog('error', 'create_client', {
              companyId,
              phone: incomingPhone,
              error: createErr.message,
            });
            throw createError;
          }
        }

        clientId = linkedClient.id;
        chatLog('info', 'link_client', {
          companyId,
          phone: incomingPhone,
          clientId,
          clientCreated,
        });
      }

      if (from === 'usuario' && linkedClient) {
        const notifyTargets = matched.length ? matched : [linkedClient];
        await Promise.all(
          notifyTargets.map((client) =>
            createCompanyNotification({
              companyId: client.companyId,
              type: 'whatsapp_reply',
              title: 'Nueva respuesta por WhatsApp',
              message: `${client.name} respondió por WhatsApp.`,
              actionUrl: `/?view=clients&clientId=${encodeURIComponent(client.id)}`,
              data: {
                type: 'whatsapp_reply',
                clientId: client.id,
                clientName: client.name,
                phone: incomingPhone,
              },
              audienceRoles: ['super_admin', 'reviewer'],
            }).catch((notificationError) => {
              const noteErr = notificationError as Error;
              chatLog('error', 'notify', {
                companyId,
                phone: incomingPhone,
                clientId: client.id,
                error: noteErr.message,
              });
            })
          )
        );
      }

      res.status(201).json({
        ...record.get({ plain: true }),
        clientId,
        clientCreated,
      });
    } catch (error: unknown) {
      const err = error as Error & { name?: string; code?: string; original?: { code?: string } };
      chatLog('error', 'addConv', {
        companyId: req.user?.companyId,
        phone: req.body?.phone,
        error: err.message,
      });
      console.error('addConv error:', error);
      const isConnectionError =
        err?.name === 'SequelizeConnectionRefusedError' ||
        err?.code === 'ECONNREFUSED' ||
        err?.original?.code === 'ECONNREFUSED';
      const message =
        process.env.NODE_ENV === 'development' && isConnectionError
          ? 'No se pudo conectar a la base de datos PostgreSQL. Comprueba que esté en ejecución y que PG_HOST, PG_PORT, PG_NAME, PG_USER, PG_PASSWORD en .env sean correctos.'
          : 'Internal server error';
      res.status(500).json({ error: message });
    }
  },
];


const ALLOWED_UPDATE_FIELDS = ['phone', 'mensaje', 'from', 'baja_logica'] as const;

const updateConv = [
  body('phone')
    .optional()
    .isString()
    .withMessage('phone must be a string')
    .trim(),
  body('mensaje')
    .optional()
    .isString()
    .withMessage('mensaje must be a string'),
  body('from')
    .optional()
    .isIn(['usuario', 'bot'])
    .withMessage('from must be "usuario" or "bot"'),
  body('baja_logica')
    .optional()
    .isBoolean()
    .withMessage('baja_logica must be true or false'),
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

      const identifier = (req.params.id ?? '').trim();
      if (!identifier) {
        res.status(400).json({ error: 'Identifier (id or phone) is required' });
        return;
      }

      const updateData: Record<string, unknown> = {};
      for (const key of ALLOWED_UPDATE_FIELDS) {
        if (req.body[key] !== undefined) {
          updateData[key] = req.body[key];
        }
      }

      if (Object.keys(updateData).length === 0) {
        res.status(400).json({ error: 'At least one field to update is required' });
        return;
      }

      const isId = /^\d+$/.test(identifier);

      if (isId) {
        const id = parseInt(identifier, 10);
        const record = await Conversations.findOne({ where: { id, companyId } });
        if (!record) {
          res.status(404).json({ error: 'Conversation not found' });
          return;
        }
        await record.update(updateData);
        res.json(record);
      } else {
        const [count] = await Conversations.update(updateData, {
          where: { phone: identifier, companyId },
        });
        res.json({ updated: count, phone: identifier, ...updateData });
      }
    } catch (error: unknown) {
      console.error('updateConv error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

const bajaLogicaConv = [
  body('baja_logica')
    .isBoolean()
    .withMessage('baja_logica must be true or false'),
  body('notify').optional().isBoolean().withMessage('notify must be true or false'),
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

      const { baja_logica } = req.body as { baja_logica: boolean; notify?: boolean };
      const phone = req.params.phone;
      if (baja_logica && (await countUserMessages(companyId, phone)) <= 1) {
        res.json({ updated: 0, phone, baja_logica: false, notified: false });
        return;
      }
      const updated = await setConversationPaused(companyId, phone, baja_logica);
      if (updated === 0) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      let notified = false;
      if (req.body.notify === true) {
        const bot = baja_logica ? await BotBehavior.findOne({ where: { companyId } }) : null;
        const notice = baja_logica
          ? (bot?.handoffMessage || '').trim() || HANDOFF_NOTICE
          : RESUME_NOTICE;
        try {
          await recordConversationMessage({
            companyId,
            phone,
            mensaje: notice,
            from: 'bot',
          });
          const integration = await findActiveWhatsappIntegrationByCompanyId(companyId);
          if (!integration) throw new Error('sin integración de WhatsApp');
          const to = phone.replace(/\D/g, '') || phone.trim();
          await sendWhatsappTextMessage(whatsappIntegrationToGraphContext(integration), to, notice);
          notified = true;
        } catch (noticeError) {
          console.error('bajaLogicaConv notice:', noticeError);
        }
      }

      res.json({ updated, phone, baja_logica, notified });
    } catch (error: unknown) {
      console.error('bajaLogicaConv error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export { addConv, bajaLogicaConv, updateConv };

// Bot conversations by client (clientId -> client.phone -> conversations.phone)
export const getClientConversations = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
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

    if (!hasPermission(req.user?.permissions, 'conversations.view') || !canAccessClientRecord(req, client)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const clientDigits = client.phone ? normalizePhone(client.phone) : '';
    if (!clientDigits) {
      res.json([]);
      return;
    }

    // shortcut: filtra en memoria por dígitos; indexar teléfono normalizado si el volumen crece
    const conversations = await Conversations.findAll({
      where: { companyId },
      order: [['created_at', 'ASC']],
    });

    res.json(
      conversations.filter((row) => normalizePhone(row.phone || '') === clientDigits)
    );
  } catch (error) {
    const err = error as Error;
    chatLog('error', 'list_client_chat', {
      companyId: req.user?.companyId,
      clientId: req.params.clientId,
      error: err.message,
    });
    console.error('Get client conversations error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};