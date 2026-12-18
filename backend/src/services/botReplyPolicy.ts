export type BotMode = 'active' | 'inactive' | 'test';

export const DEFAULT_UNAVAILABLE_MESSAGE =
  'Por ahora el asistente no está disponible. Un asesor te atenderá en cuanto pueda.';

const UNKNOWN_REPLY =
  'para ese dato especifico, necesitarias consultarlo con un asesor humano';

export const ADVISOR_FIRST_LINE =
  'Si quieres hablar con un asesor, escríbelo cuando quieras.';

export const HANDOFF_NOTICE =
  'A partir de aquí te escribe una persona. Esto ya no es el asistente automático.';

export const RESUME_NOTICE = 'El asistente automático vuelve a responder.';

export function asksForAdvisor(text: string): boolean {
  return /\b(asesor\w*|humano|persona)\b/.test(fold(text));
}

export function normalizeBotMode(mode: unknown, isActive: unknown): BotMode {
  if (mode === 'active' || mode === 'inactive' || mode === 'test') return mode;
  return isActive === false ? 'inactive' : 'active';
}

export function lastPhoneDigits(value: string): string {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function phoneInTestList(phone: string, listText: string): boolean {
  const incoming = lastPhoneDigits(phone);
  if (incoming.length < 7) return false;
  return String(listText || '')
    .split(/[\s,;]+/)
    .map(lastPhoneDigits)
    .filter((item) => item.length >= 7)
    .some((item) => item === incoming || item.endsWith(incoming) || incoming.endsWith(item));
}

function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Si el agente contestó con el texto fijo de "no entiendo", usa el mensaje configurado. */
export function applyFallbackMessage(mensaje: string, fallbackMessage: string): string {
  const fallback = fallbackMessage.trim();
  const trimmed = mensaje.trim();
  if (!fallback) return mensaje;
  if (!trimmed || trimmed === '__FALLBACK__') return fallback;
  const flat = fold(trimmed);
  if (flat.includes(UNKNOWN_REPLY) && flat.length < 320) return fallback;
  return mensaje;
}

export function decideBotReply(input: {
  mode: unknown;
  isActive: unknown;
  testPhones: string;
  phone: string;
  mensaje: string;
  fallbackMessage: string;
  unavailableMessage: string;
  sendUnavailableMessage?: boolean;
}): { send: boolean; halt?: boolean; mensaje: string; code?: 'BOT_INACTIVE' | 'BOT_TEST_MODE' | 'BOT_PAUSED' } {
  const mode = normalizeBotMode(input.mode, input.isActive);
  const paused =
    mode === 'inactive'
      ? 'BOT_INACTIVE'
      : mode === 'test' && !phoneInTestList(input.phone, input.testPhones)
        ? 'BOT_TEST_MODE'
        : null;
  if (paused) {
    const notice = input.sendUnavailableMessage === false ? '' : input.unavailableMessage.trim();
    if (!notice) return { send: false, mensaje: input.mensaje, code: paused };
    return { send: true, halt: true, mensaje: notice, code: paused };
  }
  return {
    send: true,
    mensaje: applyFallbackMessage(input.mensaje, input.fallbackMessage),
  };
}
