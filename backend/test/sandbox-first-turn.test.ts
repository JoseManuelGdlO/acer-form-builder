import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { Response } from 'express';
import { postSandboxChat } from '../src/controllers/bot.controller';
import type { AuthRequest } from '../src/middleware/auth.middleware';
import { BotBehavior, Conversations, FAQ } from '../src/models';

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

async function invoke(text: string, res: ReturnType<typeof createRes>) {
  const req = {
    user: { companyId: 'company-1', id: 'user-1' },
    body: { text },
  } as AuthRequest;

  for (const layer of postSandboxChat) {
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

describe('POST /api/bot/sandbox primer turno', () => {
  const originalFetch = global.fetch;
  let lastBot: { id: number; phone: string; from: 'bot'; baja_logica: boolean; mensaje: string; update: (patch: { mensaje: string }) => Promise<void> };
  let paused: boolean | null;
  let created: string[];

  beforeEach(() => {
    paused = null;
    created = [];
    lastBot = {
      id: 2,
      phone: '0000000099',
      from: 'bot',
      baja_logica: true,
      mensaje: 'En un momento se pondra en contacto contigo un asesor',
      async update(patch) {
        this.mensaje = patch.mensaje;
      },
    };
    mock.method(BotBehavior, 'findOne', async () => ({
      greeting: '¡Hola! Soy el asistente virtual. ¿En qué puedo ayudarte hoy?',
      advisorPhrases: 'quiero un asesor\nasesor',
      handoffMessage: 'En un momento se pondra en contacto contigo un asesor',
      supportPhrases: 'cuanto me falta por pagar',
      unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    }));
    mock.method(FAQ, 'findAll', async () => []);
    mock.method(Conversations, 'create', async (row: { mensaje?: string }) => {
      created.push(String(row.mensaje ?? ''));
      return { get: () => ({ id: 'conv-1' }) };
    });
    let finds = 0;
    mock.method(Conversations, 'findAll', async () => {
      finds += 1;
      if (finds === 1) return [];
      return [lastBot];
    });
    mock.method(Conversations, 'findOne', async () => lastBot);
    mock.method(Conversations, 'destroy', async () => 0);
    mock.method(Conversations, 'update', async (_patch: { baja_logica: boolean }) => {
      paused = _patch.baja_logica;
      return [1];
    });
    global.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    mock.restoreAll();
  });

  it('reescribe el saludo y no deja pausado el chat', async () => {
    const res = createRes();
    await invoke('hola', res);
    assert.equal(res.statusCode, 202);
    assert.match(lastBot.mensaje, /asistente virtual/);
    assert.equal(lastBot.mensaje.includes('qué viajes hay disponibles'), false);
    assert.equal(created.some((text) => text.includes('qué viajes hay disponibles')), true);
    assert.equal(paused, false);
  });

  it('si n8n deja un saludo de más, lo borra', async () => {
    const hint = {
      id: 3,
      phone: '0000000099',
      from: 'bot' as const,
      baja_logica: true,
      mensaje: 'viejo',
      async update(patch: { mensaje: string }) {
        this.mensaje = patch.mensaje;
      },
    };
    const extra = { id: 4, phone: '0000000099', from: 'bot' as const, baja_logica: true, mensaje: '¡Hola! Soy el asistente virtual. ¿En qué puedo ayudarte hoy?' };
    let destroyed: unknown;
    let finds = 0;
    mock.method(Conversations, 'findAll', async () => {
      finds += 1;
      if (finds === 1) return [];
      return [lastBot, hint, extra];
    });
    mock.method(Conversations, 'destroy', async (opts: { where?: { id?: number[] } }) => {
      destroyed = opts.where?.id;
      return 1;
    });
    const res = createRes();
    await invoke('hola', res);
    assert.equal(res.statusCode, 202);
    assert.deepEqual(destroyed, [4]);
    assert.match(lastBot.mensaje, /asistente virtual/);
    assert.match(hint.mensaje, /qué viajes hay disponibles/);
  });

  it('si pide asesor de entrada, saluda y pide que lo reescriba', async () => {
    lastBot.mensaje = 'En un momento se pondra en contacto contigo un asesor';
    const res = createRes();
    await invoke('quiero un asesor', res);
    assert.equal(res.statusCode, 202);
    assert.match(lastBot.mensaje, /asistente virtual/);
    assert.equal(created.some((text) => text.includes('escríbelo de nuevo')), true);
    assert.equal(lastBot.mensaje.includes('En un momento'), false);
    assert.equal(paused, false);
  });
});
