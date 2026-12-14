import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { Response } from 'express';
import { config } from '../src/config/env';
import { sendAndAddToChat } from '../src/controllers/messages.controller';
import type { AuthRequest } from '../src/middleware/auth.middleware';
import { Client, Conversations } from '../src/models';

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

  beforeEach(() => {
    calls = [];
    config.bridge.apiToken = 'bridge-token';
    config.bridge.baseUrl = 'http://asistente.test';
    config.bridge.phoneNumberId = '123456789012345';
    mock.method(Client, 'findAll', async () => []);
    mock.method(Conversations, 'create', async () => ({
      get: () => ({ id: 'conv-1' }),
    }));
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

  function sentBody(): Record<string, unknown> {
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://asistente.test/api/whatsapp/send');
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer bridge-token');
    return JSON.parse(String(calls[0].init.body)) as Record<string, unknown>;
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
});
