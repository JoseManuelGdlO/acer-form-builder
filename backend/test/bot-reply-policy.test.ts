import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  asksForAdvisor,
  clampResponseDelay,
  decideBotReply,
  isGreetingOnly,
  matchesSupportFaq,
  resolveTurnReply,
} from '../src/services/botReplyPolicy';

const FALLBACK = 'No entendí. Te paso el teléfono de la sucursal.';

describe('decideBotReply', () => {
  it('deja pasar el mensaje cuando el bot está activo', () => {
    const result = decideBotReply({
      mode: 'active',
      isActive: true,
      testPhones: '',
      phone: '5511111111',
      mensaje: 'hola',
      fallbackMessage: FALLBACK,
      unavailableMessage: '',
    });
    assert.equal(result.send, true);
    assert.equal(result.mensaje, 'hola');
  });

  it('trata isActive false como inactivo si no hay mode', () => {
    const result = decideBotReply({
      mode: undefined,
      isActive: false,
      testPhones: '',
      phone: '5511111111',
      mensaje: 'hola',
      fallbackMessage: FALLBACK,
      unavailableMessage: '',
    });
    assert.equal(result.send, false);
    assert.equal(result.code, 'BOT_INACTIVE');
  });

  it('en prueba manda el aviso a quien no está en la lista', () => {
    const result = decideBotReply({
      mode: 'test',
      isActive: true,
      testPhones: '6180000000',
      phone: '5511111111',
      mensaje: 'hola',
      fallbackMessage: FALLBACK,
      unavailableMessage: 'Estamos en pruebas.',
    });
    assert.equal(result.send, true);
    assert.equal(result.halt, true);
    assert.equal(result.mensaje, 'Estamos en pruebas.');
  });

  it('con el aviso apagado no responde', () => {
    const result = decideBotReply({
      mode: 'inactive',
      isActive: false,
      testPhones: '',
      phone: '5511111111',
      mensaje: 'hola',
      fallbackMessage: FALLBACK,
      unavailableMessage: 'Volvemos en un momento.',
      sendUnavailableMessage: false,
    });
    assert.equal(result.send, false);
    assert.equal(result.code, 'BOT_INACTIVE');
  });
});

describe('reglas de turno', () => {
  it('detecta frases configurables de asesor', () => {
    assert.equal(asksForAdvisor('Quiero hablar con un asesor', 'hablar con un asesor'), true);
    assert.equal(asksForAdvisor('cuanto cuesta el viaje', 'hablar con un asesor'), false);
  });

  it('reconoce un saludo solo', () => {
    assert.equal(isGreetingOnly('Buenos días'), true);
    assert.equal(isGreetingOnly('hola, quiero un viaje'), false);
  });

  it('coincide con una FAQ de soporte activa', () => {
    assert.equal(
      matchesSupportFaq('donde esta el camion', [
        { question: '¿Dónde está el camión?', isSupport: true, isActive: true },
      ]),
      true
    );
    assert.equal(
      matchesSupportFaq('donde esta el camion', [
        { question: '¿Dónde está el camión?', isSupport: false, isActive: true },
      ]),
      false
    );
  });

  it('en saludo usa el greeting y en soporte canaliza', () => {
    const hello = resolveTurnReply({
      lastUserText: 'hola',
      llmMensaje: 'Tenemos viajes a McAllen',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: false,
      supportFaqs: [],
    });
    assert.equal(hello.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.equal(hello.handoff, false);

    const support = resolveTurnReply({
      lastUserText: '¿Dónde está el camión?',
      llmMensaje: 'Viajes disponibles',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [{ question: '¿Dónde está el camión?', isSupport: true, isActive: true }],
    });
    assert.equal(support.handoff, true);
    assert.equal(support.mensaje, 'Te paso con una persona.');
  });

  it('el delay nunca es negativo y no pasa de 5 segundos', () => {
    assert.equal(clampResponseDelay(-10), 0);
    assert.equal(clampResponseDelay(800), 800);
    assert.equal(clampResponseDelay(9000), 5000);
  });
});
