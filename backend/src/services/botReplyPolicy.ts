export type BotMode = 'active' | 'inactive' | 'test';

export const DEFAULT_UNAVAILABLE_MESSAGE =
  'Por ahora el asistente no está disponible. Un asesor te atenderá en cuanto pueda.';

const UNKNOWN_REPLY =
  'para ese dato especifico, necesitarias consultarlo con un asesor humano';

export const HANDOFF_NOTICE =
  'A partir de aquí te escribe una persona. Esto ya no es el asistente automático.';

export const RESUME_NOTICE = 'El asistente automático vuelve a responder.';

export const DEFAULT_ADVISOR_PHRASES = [
  'hablar con un asesor',
  'quiero un asesor',
  'pásame con una persona',
  'quiero hablar con alguien',
  'atención humana',
  'asesor',
].join('\n');

export const DEFAULT_INTENT_QUESTION =
  '¿Quieres información para comprar un viaje, o necesitas soporte con un viaje que ya tienes? Soporte es, por ejemplo, boletos, pases de abordar, horarios o ubicación del camión.';

export const DEFAULT_SUPPORT_PHRASES = [
  'cuanto me falta por pagar',
  'me falta por pagar',
  'ya aparté',
  'ya reserve',
  'mi viaje',
  'pase de abordar',
  'donde esta el camion',
].join('\n');

export const DEFAULT_UNKNOWN_MESSAGE =
  'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?';

export const DEFAULT_HELP_HINT =
  'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.';

const GREETING_ONLY = new Set([
  'hola',
  'holi',
  'hey',
  'hello',
  'buen dia',
  'buenos dias',
  'buenas',
  'buenas tardes',
  'buenas noches',
  'que tal',
  'que onda',
]);

export function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function asksForAdvisor(text: string, phrasesText = DEFAULT_ADVISOR_PHRASES): boolean {
  const folded = fold(text);
  if (!folded) return false;
  const phrases = String(phrasesText || DEFAULT_ADVISOR_PHRASES)
    .split(/\n+/)
    .map(fold)
    .filter(Boolean);
  return phrases.some((phrase) => folded.includes(phrase));
}

export function asksForSupport(text: string, phrasesText = DEFAULT_SUPPORT_PHRASES): boolean {
  return asksForAdvisor(text, phrasesText || DEFAULT_SUPPORT_PHRASES);
}

const ACCEPT_OFFER = new Set(['si', 'ok', 'claro', 'dale', 'va', 'de acuerdo', 'por favor', 'si por favor']);

export function acceptsAdvisorOffer(text: string, advisorPhrases = DEFAULT_ADVISOR_PHRASES): boolean {
  if (asksForAdvisor(text, advisorPhrases)) return true;
  const folded = fold(text).replace(/[!¡?¿.,;:]/g, '').trim();
  return ACCEPT_OFFER.has(folded);
}

export function offeredAdvisor(lastBotText: string, unknownMessage: string): boolean {
  const folded = fold(lastBotText);
  if (!folded) return false;
  const unknown = fold(unknownMessage || DEFAULT_UNKNOWN_MESSAGE);
  return Boolean(unknown && folded.includes(unknown));
}

export function isUnknownReply(
  mensaje: string,
  fallbackMessage = '',
  unknownMessage = DEFAULT_UNKNOWN_MESSAGE
): boolean {
  const trimmed = mensaje.trim();
  if (!trimmed || trimmed === '__UNKNOWN__' || trimmed === '__FALLBACK__') return true;
  const flat = fold(trimmed);
  if (flat.includes(UNKNOWN_REPLY) && flat.length < 320) return true;
  if (fallbackMessage.trim() && fold(trimmed) === fold(fallbackMessage)) return true;
  if (unknownMessage.trim() && fold(trimmed).includes(fold(unknownMessage))) return true;
  return false;
}

export function isGreetingOnly(text: string): boolean {
  let folded = fold(text).replace(/[!¡?¿.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!folded) return false;
  const phrases = [...GREETING_ONLY].sort((a, b) => b.length - a.length);
  let previous = '';
  while (folded && folded !== previous) {
    previous = folded;
    for (const phrase of phrases) {
      const pattern = new RegExp(`(?:^|\\s)${phrase}(?:\\s|$)`);
      if (!pattern.test(folded)) continue;
      folded = folded.replace(pattern, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
  }
  return folded === '';
}

/** shortcut: coincidencia por texto de la pregunta, pasar a similitud si hay falsos positivos. */
export function matchesSupportFaq(
  text: string,
  faqs: Array<{ question: string; isSupport?: boolean; isActive?: boolean }>
): boolean {
  const folded = fold(text);
  if (folded.length < 4) return false;
  return faqs.some((faq) => {
    if (faq.isSupport !== true || faq.isActive === false) return false;
    const question = fold(faq.question).replace(/[!¡?¿.,;:]/g, '').trim();
    if (question.length < 4) return false;
    return folded.includes(question) || (folded.length >= 8 && question.includes(folded));
  });
}

export function clampResponseDelay(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(5000, Math.round(n));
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

export function resolveTurnReply(input: {
  lastUserText: string;
  llmMensaje: string;
  greeting: string;
  advisorPhrases: string;
  handoffMessage: string;
  hasBotMessage: boolean;
  supportFaqs: Array<{ question: string; isSupport?: boolean; isActive?: boolean }>;
  supportPhrases?: string;
  unknownMessage?: string;
  helpHint?: string;
  lastBotText?: string;
  fallbackMessage?: string;
}): { mensaje: string; followUp?: string; handoff: boolean; outcome?: 'unknown' | 'handoff' } {
  const handoffMessage = input.handoffMessage.trim() || HANDOFF_NOTICE;
  const unknownMessage = (input.unknownMessage ?? '').trim() || DEFAULT_UNKNOWN_MESSAGE;
  const helpHint = (input.helpHint ?? '').trim() || DEFAULT_HELP_HINT;
  const wantsHuman =
    asksForAdvisor(input.lastUserText, input.advisorPhrases) ||
    asksForSupport(input.lastUserText, input.supportPhrases ?? DEFAULT_SUPPORT_PHRASES) ||
    matchesSupportFaq(input.lastUserText, input.supportFaqs);
  const lastBot = (input.lastBotText ?? '').trim();
  const restarted = lastBot === RESUME_NOTICE || lastBot === HANDOFF_NOTICE || lastBot === handoffMessage;
  if (!input.hasBotMessage || restarted) {
    const greeting = input.greeting.trim() || input.llmMensaje;
    const followUp = wantsHuman
      ? 'Si quieres hablar con un asesor o necesitas soporte, escríbelo de nuevo.'
      : helpHint;
    return { mensaje: greeting, followUp, handoff: false };
  }
  if (isGreetingOnly(input.lastUserText)) {
    return { mensaje: input.greeting.trim() || input.llmMensaje, followUp: helpHint, handoff: false };
  }
  if (wantsHuman) {
    return { mensaje: handoffMessage, handoff: true, outcome: 'handoff' };
  }
  if (
    offeredAdvisor(input.lastBotText ?? '', unknownMessage) &&
    acceptsAdvisorOffer(input.lastUserText, input.advisorPhrases)
  ) {
    return { mensaje: handoffMessage, handoff: true, outcome: 'handoff' };
  }
  if (isUnknownReply(input.llmMensaje, input.fallbackMessage ?? '', unknownMessage)) {
    return {
      mensaje: unknownMessage,
      handoff: false,
      outcome: 'unknown',
    };
  }
  return { mensaje: input.llmMensaje, handoff: false };
}
