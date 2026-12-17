import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { BotBehavior } from '../models';
import { AuthRequest } from '../middleware/auth.middleware';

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
  body('responseDelay').optional().isInt({ min: 0 }),
  body('isActive').optional().isBoolean(),
  body('mode').optional().isIn(['active', 'inactive', 'test']),
  body('testPhones').optional({ nullable: true }).isString().isLength({ max: 4000 }),
  body('unavailableMessage').optional().isString().isLength({ max: 4000 }),
  body('sendUnavailableMessage').optional().isBoolean(),
  body('branchesText').optional().isString().isLength({ max: 65535 }),
  body('socialLinks').optional().isString().isLength({ max: 65535 }),
  body('contactPhone').optional().isString().isLength({ max: 64 }),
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
