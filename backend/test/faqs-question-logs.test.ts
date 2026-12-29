import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { Response } from 'express';
import { getQuestionLogs } from '../src/controllers/faqs.controller';
import type { AuthRequest } from '../src/middleware/auth.middleware';
import { BotQuestionLog, FAQ } from '../src/models';

const COMPANY_ID = '550e8400-e29b-41d4-a716-446655440000';

function createRes() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
}

async function invoke(query: Record<string, unknown>, user?: { companyId?: string }) {
  const req = { user, query } as AuthRequest;
  const res = createRes();
  await getQuestionLogs(req, res as unknown as Response);
  return res;
}

function log(partial: {
  folded: string;
  mensaje: string;
  outcome?: string;
  createdAt: Date;
}) {
  return {
    folded: partial.folded,
    mensaje: partial.mensaje,
    outcome: partial.outcome ?? 'unknown',
    createdAt: partial.createdAt,
  };
}

describe('GET /api/faqs/question-logs', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('responde 401 sin companyId', async () => {
    const res = await invoke({});
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: 'Authentication required' });
  });

  it('en suggestions agrupa, ordena por count, excluye FAQs y corta a 8', async () => {
    const t = (n: number) => new Date(`2026-12-28T12:00:0${n}.000Z`);
    mock.method(BotQuestionLog, 'findAll', async () => [
      log({ folded: 'como reservo', mensaje: '¿Cómo reservo?', createdAt: t(9) }),
      log({ folded: 'pregunta 1', mensaje: 'pregunta 1', createdAt: t(8) }),
      log({ folded: 'pregunta 1', mensaje: 'pregunta 1', createdAt: t(7) }),
      log({ folded: 'pregunta 2', mensaje: 'pregunta 2', createdAt: t(6) }),
      log({ folded: 'pregunta 3', mensaje: 'pregunta 3', createdAt: t(5) }),
      log({ folded: 'pregunta 4', mensaje: 'pregunta 4', createdAt: t(4) }),
      log({ folded: 'pregunta 5', mensaje: 'pregunta 5', createdAt: t(3) }),
      log({ folded: 'pregunta 6', mensaje: 'pregunta 6', createdAt: t(2) }),
      log({ folded: 'pregunta 7', mensaje: 'pregunta 7', createdAt: t(1) }),
      log({ folded: 'pregunta 8', mensaje: 'pregunta 8', createdAt: t(0) }),
      log({ folded: 'pregunta 9', mensaje: 'pregunta 9', createdAt: new Date('2026-12-27T12:00:00.000Z') }),
    ]);
    mock.method(FAQ, 'findAll', async () => [{ question: '¿Cómo reservo?' }]);

    const res = await invoke({ view: 'suggestions' }, { companyId: COMPANY_ID });
    const rows = res.body as Array<{ folded: string; count: number }>;
    assert.equal(res.statusCode, 200);
    assert.equal(rows.length, 8);
    assert.equal(rows[0].folded, 'pregunta 1');
    assert.equal(rows[0].count, 2);
    assert.equal(rows.some((row) => row.folded === 'como reservo'), false);
    assert.equal(rows.some((row) => row.folded === 'pregunta 9'), false);
  });

  it('en history devuelve el historial agrupado sin filtrar FAQs', async () => {
    mock.method(BotQuestionLog, 'findAll', async () => [
      log({
        folded: 'como reservo',
        mensaje: '¿Cómo reservo?',
        createdAt: new Date('2026-12-28T12:00:02.000Z'),
      }),
      log({
        folded: 'como reservo',
        mensaje: '¿Cómo reservo?',
        createdAt: new Date('2026-12-28T12:00:01.000Z'),
      }),
      log({
        folded: 'hablar con asesor',
        mensaje: 'quiero hablar con un asesor',
        outcome: 'handoff',
        createdAt: new Date('2026-12-28T12:00:00.000Z'),
      }),
    ]);
    mock.method(FAQ, 'findAll', async () => [{ question: '¿Cómo reservo?' }]);

    const res = await invoke({ view: 'history' }, { companyId: COMPANY_ID });
    const rows = res.body as Array<{ folded: string; count: number; outcome: string }>;
    assert.equal(rows.length, 2);
    assert.equal(rows[0].folded, 'como reservo');
    assert.equal(rows[0].count, 2);
    assert.equal(rows[1].outcome, 'handoff');
  });

  it('responde 500 si findAll falla', async () => {
    mock.method(BotQuestionLog, 'findAll', async () => {
      throw new Error('db down');
    });
    mock.method(FAQ, 'findAll', async () => []);
    const res = await invoke({}, { companyId: COMPANY_ID });
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: 'Internal server error' });
  });
});

describe('BotQuestionLog validate', () => {
  const valid = {
    companyId: COMPANY_ID,
    phone: '5511111111',
    mensaje: 'cuál es el color del cielo',
    folded: 'cual es el color del cielo',
    outcome: 'unknown' as const,
  };

  it('acepta un registro válido', async () => {
    await BotQuestionLog.build(valid).validate();
  });

  it('rechaza outcome inválido y mensaje vacío', async () => {
    await assert.rejects(() =>
      BotQuestionLog.build({ ...valid, outcome: 'other' as typeof valid.outcome }).validate()
    );
    await assert.rejects(() => BotQuestionLog.build({ ...valid, mensaje: '' }).validate());
  });
});
