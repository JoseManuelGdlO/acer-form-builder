/** Teléfono fijo de la caja de arena. n8n lo trata como un chat y el API no lo manda a WhatsApp. */
export const SANDBOX_PHONE = '0000000099';

/** Id de entrada que parseInfoWebhook ya acepta para TravelUp. */
export const SANDBOX_PHONE_NUMBER_ID = '1548756301654684';

const DEFAULT_WEBHOOK =
  'https://intelekia-n8n.vvggha.easypanel.host/webhook/0d76ba8c-2992-45d7-83a0-7a8eaf595339';

export function isSandboxPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  const last = digits.length > 10 ? digits.slice(-10) : digits;
  return last === SANDBOX_PHONE;
}

export function sandboxWebhookUrl(): string {
  return (process.env.N8N_SANDBOX_WEBHOOK_URL || DEFAULT_WEBHOOK).trim();
}
