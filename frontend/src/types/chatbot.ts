export interface FAQ {
  id: string;
  question: string;
  answer: string;
  category?: string;
  order: number;
  isActive: boolean;
  isSupport: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BotMode = 'active' | 'inactive' | 'test';

export interface BotBehavior {
  name: string;
  greeting: string;
  personality: string;
  tone: 'formal' | 'friendly' | 'professional';
  fallbackMessage: string;
  responseDelay: number; // en milisegundos
  isActive: boolean;
  mode: BotMode;
  testPhones: string;
  unavailableMessage: string;
  sendUnavailableMessage: boolean;
  branchesText: string;
  socialLinks: string;
  contactPhone: string;
  advisorPhrases: string;
  intentQuestion: string;
  handoffMessage: string;
  supportPhrases: string;
  unknownMessage: string;
  helpHint: string;
}

export interface BotQuestionLogGroup {
  folded: string;
  mensaje: string;
  count: number;
  outcome: 'unknown' | 'handoff' | string;
  lastAt: string;
}

export const DEFAULT_BOT_BEHAVIOR: BotBehavior = {
  name: 'Asistente',
  greeting: '¡Hola! Soy el asistente virtual. ¿En qué puedo ayudarte hoy?',
  personality: 'Soy un asistente amable y profesional. Mi objetivo es ayudar a resolver dudas de manera clara y eficiente.',
  tone: 'professional',
  fallbackMessage: 'Lo siento, no tengo información sobre esa consulta. Por favor, contacta a nuestro equipo de soporte para más ayuda.',
  responseDelay: 500,
  isActive: true,
  mode: 'active',
  testPhones: '',
  unavailableMessage: 'Por ahora el asistente no está disponible. Un asesor te atenderá en cuanto pueda.',
  sendUnavailableMessage: true,
  branchesText: '',
  socialLinks: '',
  contactPhone: '',
  advisorPhrases:
    'hablar con un asesor\nquiero un asesor\npásame con una persona\nquiero hablar con alguien\natención humana\nasesor',
  intentQuestion:
    '¿Quieres información para comprar un viaje, o necesitas soporte con un viaje que ya tienes? Soporte es, por ejemplo, boletos, pases de abordar, horarios o ubicación del camión.',
  handoffMessage: 'A partir de aquí te escribe una persona. Esto ya no es el asistente automático.',
  supportPhrases:
    'cuanto me falta por pagar\nme falta por pagar\nya aparté\nya reserve\nmi viaje\npase de abordar\ndonde esta el camion',
  unknownMessage: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
  helpHint:
    'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
};
