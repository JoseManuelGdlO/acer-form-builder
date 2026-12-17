import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decideBotReply } from '../src/services/botReplyPolicy';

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
