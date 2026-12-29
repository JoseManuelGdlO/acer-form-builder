import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { Response } from 'express';
import { config } from '../src/config/env';
import { sendAndAddToChat } from '../src/controllers/messages.controller';
import type { AuthRequest } from '../src/middleware/auth.middleware';
import { BotBehavior, BotQuestionLog, Client, Conversations, FAQ, User } from '../src/models';

const PLAYGROUND_ID = 'wamid.playground.550e8400-e29b-41d4-a716-446655440000';
const REAL_ID = 'wamid.HBgNNTIxNTUxMTExMTExMxUCABBYEjAxMjM0NTY3ODlBQkNERUY';
const PHONE = '+5215511111111';
const TEXT = 'hola prueba';

const originalBridge = {
  apiToken: config.bridge.apiToken,
  baseUrl: config.bridge.baseUrl,
  phoneNumberId: config.bridge.phoneNumberId,
};
const originalFetch = global.fetch;

function createRes() {
  return {
    statusCode: 0,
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

async function invoke(body: Record<string, unknown>, res: ReturnType<typeof createRes>) {
  const req = {
    user: { companyId: 'company-1', id: 'user-1' },
    body,
  } as AuthRequest;

  for (const layer of sendAndAddToChat) {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: unknown) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };
      const result = layer(req, res as unknown as Response, done);
      if (result && typeof (result as Promise<void>).then === 'function') {
        (result as Promise<void>).then(() => done(), done);
      }
    });
  }
}

describe('POST /api/whatsapp/send body', () => {
  let calls: Array<{ url: string; init: RequestInit }>;
  let botRow: {
    mode: string;
    isActive: boolean;
    testPhones: string;
    fallbackMessage: string;
    unavailableMessage: string;
    greeting: string;
    advisorPhrases: string;
    handoffMessage: string;
    unknownMessage: string;
    helpHint: string;
    supportPhrases: string;
    responseDelay: number;
  };

  beforeEach(() => {
    calls = [];
    botRow = {
      mode: 'active',
      isActive: true,
      testPhones: '',
      fallbackMessage: 'Lo siento, no entendí.',
      unavailableMessage: '',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'hablar con un asesor\nasesor',
      handoffMessage: 'Te paso con una persona.',
      unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
      supportPhrases: 'cuanto me falta por pagar\nme falta por pagar',
      responseDelay: 0,
    };
    config.bridge.apiToken = 'bridge-token';
    config.bridge.baseUrl = 'http://asistente.test';
    config.bridge.phoneNumberId = '123456789012345';
    mock.method(BotBehavior, 'findOne', async () => botRow);
    mock.method(Client, 'findAll', async () => []);
    mock.method(Conversations, 'create', async () => ({
      get: () => ({ id: 'conv-1' }),
    }));
    mock.method(Conversations, 'findAll', async () => [
      { id: 1, phone: PHONE, from: 'bot', baja_logica: false, mensaje: 'previo' },
    ]);
    mock.method(Conversations, 'update', async () => [1]);
    mock.method(FAQ, 'findAll', async () => []);
    mock.method(User, 'findAll', async () => []);
    mock.method(BotQuestionLog, 'create', async () => ({}));
  });

  afterEach(() => {
    config.bridge.apiToken = originalBridge.apiToken;
    config.bridge.baseUrl = originalBridge.baseUrl;
    config.bridge.phoneNumberId = originalBridge.phoneNumberId;
    global.fetch = originalFetch;
    mock.restoreAll();
  });

  function stubFetch(status: number, payload: unknown) {
    global.fetch = async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify(payload), { status });
    };
  }

  function sentBody(index = 0): Record<string, unknown> {
    assert.equal(calls[index].url, 'http://asistente.test/api/whatsapp/send');
    const headers = calls[index].init.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer bridge-token');
    return JSON.parse(String(calls[index].init.body)) as Record<string, unknown>;
  }

  it('reenvía un messageId de playground tal cual y toma el 200 como éxito', async () => {
    stubFetch(200, { ok: true, sent: true, playground: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT, messageId: PLAYGROUND_ID }, res);

    assert.deepEqual(sentBody(), {
      phoneNumberId: '123456789012345',
      to: PHONE,
      text: TEXT,
      messageId: PLAYGROUND_ID,
    });
    assert.equal(Object.hasOwn(sentBody(), 'isPlayground'), false);
    assert.equal(Object.hasOwn(sentBody(), 'isTest'), false);
    assert.equal(res.statusCode, 201);
  });

  it('reenvía un messageId real tal cual', async () => {
    stubFetch(200, { ok: true, sent: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT, messageId: REAL_ID }, res);

    assert.equal(sentBody().messageId, REAL_ID);
    assert.equal(res.statusCode, 201);
  });

  it('omite messageId cuando la petición no lo trae', async () => {
    stubFetch(200, { ok: true, sent: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);

    assert.deepEqual(sentBody(), {
      phoneNumberId: '123456789012345',
      to: PHONE,
      text: TEXT,
    });
    assert.equal(res.statusCode, 201);
  });

  it('deja el 404 de un wamid.playground. como error y no llama a Graph', async () => {
    stubFetch(404, { error: 'not registered' });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT, messageId: PLAYGROUND_ID }, res);

    const body = sentBody();
    assert.equal(body.messageId, PLAYGROUND_ID);
    assert.equal(calls[0].url.includes('graph.facebook.com'), false);
    assert.equal(res.statusCode, 404);
    assert.equal((res.body as { code?: string }).code, 'BRIDGE_SEND_FAILED');
  });

  it('no llama al bridge si el bot está inactivo', async () => {
    botRow.mode = 'inactive';
    botRow.isActive = false;
    global.fetch = async () => {
      throw new Error('no debía llamar al bridge');
    };
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);
    assert.equal(res.statusCode, 422);
    assert.equal((res.body as { code?: string }).code, 'BOT_INACTIVE');
  });

  it('en inactivo manda el aviso configurado y corta el trámite', async () => {
    stubFetch(200, { ok: true });
    botRow.mode = 'inactive';
    botRow.isActive = false;
    botRow.unavailableMessage = 'Volvemos en un momento.';
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);
    assert.equal(sentBody().text, 'Volvemos en un momento.');
    assert.equal(res.statusCode, 422);
    assert.equal((res.body as { sent?: boolean }).sent, true);
  });

  it('la caja de arena guarda la respuesta y no llama a WhatsApp', async () => {
    botRow.mode = 'test';
    botRow.testPhones = '';
    global.fetch = async () => {
      throw new Error('no debía llamar al bridge');
    };
    const res = createRes();
    await invoke({ phone: '5210000000099', mensaje: TEXT }, res);
    assert.equal(res.statusCode, 201);
    assert.equal((res.body as { sandbox?: boolean }).sandbox, true);
  });

  it('en pausa no llama a WhatsApp y el primer mensaje usa el saludo', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 2, phone: PHONE, from: 'usuario', baja_logica: true, mensaje: 'hola' },
    ]);
    global.fetch = async () => {
      throw new Error('no debía llamar al bridge');
    };
    const paused = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, paused);
    assert.equal(paused.statusCode, 422);
    assert.equal((paused.body as { code?: string }).code, 'BOT_PAUSED');

    mock.method(Conversations, 'findAll', async () => []);
    stubFetch(200, { ok: true });
    const first = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, first);
    assert.equal(first.statusCode, 201);
    assert.equal(calls.length, 2);
    assert.equal(sentBody(0).text, 'Hola, ¿en qué te ayudo?');
    assert.match(String(sentBody(1).text), /qué viajes hay disponibles/);
  });

  it('en modo de prueba solo envía a los teléfonos de la lista', async () => {
    botRow.mode = 'test';
    botRow.testPhones = '6180000000';
    global.fetch = async () => {
      throw new Error('no debía llamar al bridge');
    };
    const blocked = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, blocked);
    assert.equal(blocked.statusCode, 422);
    assert.equal((blocked.body as { code?: string }).code, 'BOT_TEST_MODE');

    stubFetch(200, { ok: true });
    botRow.testPhones = '5511111111';
    const allowed = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, allowed);
    assert.equal(sentBody().text, TEXT);
    assert.equal(allowed.statusCode, 201);
  });

  it('cambia el texto fijo de no entender por el mensaje configurado', async () => {
    stubFetch(200, { ok: true });
    botRow.fallbackMessage = 'No tengo ese dato. Escríbenos al 6180000000.';
    const res = createRes();
    await invoke(
      {
        phone: PHONE,
        mensaje:
          'Para ese dato específico, necesitarías consultarlo con un asesor humano 😊\n¿Te gustaría que te apoyemos con eso?',
      },
      res
    );
    assert.match(String(sentBody().text), /No reconozco esa pregunta/);
    assert.match(String(sentBody().text), /qué viajes hay disponibles/);
  });

  it('si el soporte pregunta por el saldo, canaliza', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 6, phone: PHONE, from: 'usuario', baja_logica: false, mensaje: '¿cuánto me falta por pagar?' },
      { id: 5, phone: PHONE, from: 'bot', baja_logica: false, mensaje: 'previo' },
    ]);
    stubFetch(200, { ok: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);
    assert.equal(sentBody().text, 'Te paso con una persona.');
    assert.equal(res.statusCode, 422);
    assert.equal((res.body as { code?: string }).code, 'BOT_PAUSED');
  });

  it('si es el primer mensaje, manda el saludo aunque pregunte otra cosa', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 3, phone: PHONE, from: 'usuario', baja_logica: false, mensaje: 'qué productos tienes disponibles' },
    ]);
    stubFetch(200, { ok: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: 'Tenemos viajes disponibles' }, res);
    assert.equal(calls.length, 2);
    assert.equal(sentBody(0).text, 'Hola, ¿en qué te ayudo?');
    assert.match(String(sentBody(1).text), /qué viajes hay disponibles/);
    assert.equal(res.statusCode, 201);
  });

  it('si el primer mensaje pide asesor, saluda y no pausa', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 4, phone: PHONE, from: 'usuario', baja_logica: false, mensaje: 'quiero hablar con un asesor' },
    ]);
    stubFetch(200, { ok: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);
    assert.equal(calls.length, 2);
    assert.equal(sentBody(0).text, 'Hola, ¿en qué te ayudo?');
    assert.match(String(sentBody(1).text), /escríbelo de nuevo/);
    assert.equal(res.statusCode, 201);
  });

  it('en el segundo mensaje, productos no pausa y manda la respuesta del flujo', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 9, phone: PHONE, from: 'usuario', baja_logica: false, mensaje: 'qué productos tienes disponibles' },
      { id: 8, phone: PHONE, from: 'bot', baja_logica: false, mensaje: 'Hola, ¿en qué te ayudo?' },
    ]);
    stubFetch(200, { ok: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: 'Tenemos Mazatlán y Europa.' }, res);
    assert.equal(sentBody().text, 'Tenemos Mazatlán y Europa.');
    assert.equal(res.statusCode, 201);
  });

  it('si pide asesor después del saludo, pausa y manda el mensaje de canalización', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 7, phone: PHONE, from: 'usuario', baja_logica: false, mensaje: 'quiero hablar con un asesor' },
      { id: 6, phone: PHONE, from: 'bot', baja_logica: false, mensaje: 'Hola, ¿en qué te ayudo?' },
    ]);
    stubFetch(200, { ok: true });
    const res = createRes();
    await invoke({ phone: PHONE, mensaje: TEXT }, res);
    assert.equal(sentBody().text, 'Te paso con una persona.');
    assert.equal(res.statusCode, 422);
    assert.equal((res.body as { code?: string }).code, 'BOT_PAUSED');
  });

  it('en la caja de arena, si pide asesor después del saludo, pausa y avisa al equipo', async () => {
    mock.method(Conversations, 'findAll', async () => [
      { id: 8, phone: '0000000099', from: 'usuario', baja_logica: false, mensaje: 'quiero hablar con un asesor' },
      { id: 5, phone: '0000000099', from: 'bot', baja_logica: false, mensaje: 'Hola, ¿en qué te ayudo?' },
    ]);
    global.fetch = async () => {
      throw new Error('no debía llamar al bridge');
    };
    const res = createRes();
    await invoke({ phone: '5210000000099', mensaje: TEXT }, res);
    assert.equal(res.statusCode, 422);
    assert.equal((res.body as { code?: string }).code, 'BOT_PAUSED');
    assert.equal((User.findAll as unknown as { mock: { calls: unknown[] } }).mock.calls.length > 0, true);
  });
});

