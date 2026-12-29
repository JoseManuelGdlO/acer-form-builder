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
    assert.equal(isGreetingOnly('Hola buenas tardes'), true);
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

  it('en el primer mensaje saluda, manda el menú y no pausa', () => {
    const hello = resolveTurnReply({
      lastUserText: 'hola',
      llmMensaje: 'Tenemos viajes a McAllen',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: false,
      supportFaqs: [],
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(hello.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(hello.followUp ?? '', /qué viajes hay disponibles/);
    assert.equal(hello.handoff, false);

    const firstProducts = resolveTurnReply({
      lastUserText: 'qué productos tienes disponibles',
      llmMensaje: 'Tenemos viajes a Mazatlán desde $2000',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'hablar con un asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: false,
      supportFaqs: [],
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(firstProducts.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(firstProducts.followUp ?? '', /qué viajes hay disponibles/);
    assert.equal(firstProducts.handoff, false);

    const later = resolveTurnReply({
      lastUserText: 'qué productos tienes disponibles',
      llmMensaje: 'Tenemos viajes a Mazatlán desde $2000',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'hablar con un asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
    });
    assert.equal(later.mensaje, 'Tenemos viajes a Mazatlán desde $2000');
    assert.equal(later.handoff, false);

    const laterHello = resolveTurnReply({
      lastUserText: 'Hola buenas tardes',
      llmMensaje: 'Estos son los viajes disponibles',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'hablar con un asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(laterHello.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(laterHello.followUp ?? '', /qué viajes hay disponibles/);
    assert.equal(laterHello.handoff, false);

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

    const firstAdvisor = resolveTurnReply({
      lastUserText: 'quiero hablar con un asesor',
      llmMensaje: 'Hola',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'hablar con un asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: false,
      supportFaqs: [],
    });
    assert.equal(firstAdvisor.handoff, false);
    assert.equal(firstAdvisor.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(firstAdvisor.followUp ?? '', /escríbelo de nuevo/);

    const firstSupport = resolveTurnReply({
      lastUserText: '¿cuánto me falta por pagar?',
      llmMensaje: 'Hola',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: false,
      supportFaqs: [],
      supportPhrases: 'cuanto me falta por pagar\nme falta por pagar',
    });
    assert.equal(firstSupport.handoff, false);
    assert.equal(firstSupport.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(firstSupport.followUp ?? '', /escríbelo de nuevo/);

    const afterResume = resolveTurnReply({
      lastUserText: 'hola',
      llmMensaje: 'Tenemos viajes a McAllen',
      greeting: 'Hola, ¿en qué te ayudo?',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      lastBotText: 'El asistente automático vuelve a responder.',
      supportFaqs: [],
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(afterResume.mensaje, 'Hola, ¿en qué te ayudo?');
    assert.match(afterResume.followUp ?? '', /qué viajes hay disponibles/);
    assert.equal(afterResume.handoff, false);
  });

  it('canaliza soporte de un viaje ya comprado', () => {
    const support = resolveTurnReply({
      lastUserText: '¿cuánto me falta por pagar?',
      llmMensaje: 'Viajes disponibles',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      supportPhrases: 'cuanto me falta por pagar\nme falta por pagar',
    });
    assert.equal(support.handoff, true);
    assert.equal(support.outcome, 'handoff');
    assert.equal(support.mensaje, 'Te paso con una persona.');
  });

  it('si no entiende ofrece asesor y no pausa', () => {
    const unknown = resolveTurnReply({
      lastUserText: 'cuál es el color del cielo en marte',
      llmMensaje: '__UNKNOWN__',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(unknown.handoff, false);
    assert.equal(unknown.outcome, 'unknown');
    assert.equal(unknown.mensaje, 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?');
    assert.equal(unknown.followUp, undefined);
  });

  it('si acepta el asesor después de la oferta, canaliza', () => {
    const accept = resolveTurnReply({
      lastUserText: 'sí',
      llmMensaje: 'ok',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      lastBotText:
        'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?\n\nPuedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
      unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(accept.handoff, true);
    assert.equal(accept.outcome, 'handoff');

    const afterMenu = resolveTurnReply({
      lastUserText: 'sí',
      llmMensaje: 'ok',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      lastBotText:
        'Hola, ¿en qué te ayudo?\n\nPuedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
      unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
      helpHint: 'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    });
    assert.equal(afterMenu.handoff, false);
  });

  it('una FAQ de compra no se trata como unknown', () => {
    const purchase = resolveTurnReply({
      lastUserText: 'cómo reservo un viaje',
      llmMensaje: 'Para reservar elige el viaje y aparta tu lugar.',
      greeting: 'Hola',
      advisorPhrases: 'asesor',
      handoffMessage: 'Te paso con una persona.',
      hasBotMessage: true,
      supportFaqs: [],
      fallbackMessage: 'Lo siento, no entendí.',
    });
    assert.equal(purchase.handoff, false);
    assert.equal(purchase.outcome, undefined);
    assert.equal(purchase.mensaje, 'Para reservar elige el viaje y aparta tu lugar.');
  });

  it('el delay nunca es negativo y no pasa de 5 segundos', () => {
    assert.equal(clampResponseDelay(-10), 0);
    assert.equal(clampResponseDelay(800), 800);
    assert.equal(clampResponseDelay(9000), 5000);
  });
});
