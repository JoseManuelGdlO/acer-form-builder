import { Response } from 'express';
import { body, validationResult } from 'express-validator';
import { BotQuestionLog, FAQ } from '../models';
import { AuthRequest } from '../middleware/auth.middleware';
import { fold } from '../services/botReplyPolicy';

export const getAllFAQs = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { isActive } = req.query;
    const where: any = { companyId };

    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
    }

    const faqs = await FAQ.findAll({
      where,
      order: [['order', 'ASC']],
    });

    // Always return an array (never an object) for consistent API contract
    res.json(Array.isArray(faqs) ? faqs : []);
  } catch (error) {
    console.error('Get all FAQs error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getQuestionLogs = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const view = req.query.view === 'history' ? 'history' : 'suggestions';
    const [logs, faqs] = await Promise.all([
      BotQuestionLog.findAll({
        where: { companyId },
        order: [['createdAt', 'DESC']],
      }),
      FAQ.findAll({
        where: { companyId, isActive: true },
        attributes: ['question'],
      }),
    ]);
    const faqFolds = faqs.map((faq) => fold(faq.question).replace(/[!¡?¿.,;:]/g, '').trim()).filter(Boolean);
    const groups = new Map<
      string,
      { folded: string; mensaje: string; count: number; outcome: string; lastAt: Date }
    >();
    for (const log of logs) {
      const key = log.folded;
      const current = groups.get(key);
      if (current) {
        current.count += 1;
      } else {
        groups.set(key, {
          folded: key,
          mensaje: log.mensaje,
          count: 1,
          outcome: log.outcome,
          lastAt: log.createdAt,
        });
      }
    }
    let rows = [...groups.values()].sort((a, b) => b.count - a.count || b.lastAt.getTime() - a.lastAt.getTime());
    if (view === 'suggestions') {
      rows = rows
        .filter((row) => {
          const folded = fold(row.mensaje).replace(/[!¡?¿.,;:]/g, '').trim();
          return !faqFolds.some((question) => {
            if (folded === question) return true;
            if (folded.length < 8 || question.length < 8) return false;
            return folded.includes(question) || question.includes(folded);
          });
        })
        .slice(0, 8);
    }
    res.json(
      rows.map((row) => ({
        folded: row.folded,
        mensaje: row.mensaje,
        count: row.count,
        outcome: row.outcome,
        lastAt: row.lastAt,
      }))
    );
  } catch (error) {
    console.error('Get question logs error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getFAQById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const faq = await FAQ.findOne({ where: { id, companyId } });

    if (!faq) {
      res.status(404).json({ error: 'FAQ not found' });
      return;
    }

    res.json(faq);
  } catch (error) {
    console.error('Get FAQ by id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const createFAQ = [
  body('question').notEmpty().withMessage('Question is required'),
  body('answer').notEmpty().withMessage('Answer is required'),
  body('order').optional().isInt(),
  body('isSupport').optional().isBoolean(),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { question, answer, category, order, isSupport } = req.body;
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const faq = await FAQ.create({
        companyId,
        question,
        answer,
        isActive: true,
        isSupport: isSupport === true,
        order: order != null ? Number(order) : 0,
        ...(category != null && category !== '' && { category }),
      });
      res.status(201).json(faq);
    } catch (error) {
      console.error('Create FAQ error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const updateFAQ = [
  body('question').optional().notEmpty(),
  body('answer').optional().notEmpty(),
  body('order').optional().isInt(),
  body('isActive').optional().isBoolean(),
  body('isSupport').optional().isBoolean(),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { id } = req.params;
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const faq = await FAQ.findOne({ where: { id, companyId } });

      if (!faq) {
        res.status(404).json({ error: 'FAQ not found' });
        return;
      }

      const patch: Record<string, unknown> = {};
      for (const key of ['question', 'answer', 'category', 'order', 'isActive', 'isSupport'] as const) {
        if (req.body[key] !== undefined) patch[key] = req.body[key];
      }
      await faq.update(patch);
      res.json(faq);
    } catch (error) {
      console.error('Update FAQ error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
];

export const deleteFAQ = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const faq = await FAQ.findOne({ where: { id, companyId } });

    if (!faq) {
      res.status(404).json({ error: 'FAQ not found' });
      return;
    }

    await faq.destroy();
    res.json({ message: 'FAQ deleted successfully' });
  } catch (error) {
    console.error('Delete FAQ error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
