import { Op, type Transaction } from 'sequelize';
import { Conversations } from '../models';
import { lastPhoneDigits } from './botReplyPolicy';

export type ConversationFromRole = 'usuario' | 'bot';

export function getConversationDatePartsForRecord(): { fecha: Date; hora: string } {
  const now = new Date();
  const fecha = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const hora = [
    now.getHours().toString().padStart(2, '0'),
    now.getMinutes().toString().padStart(2, '0'),
    now.getSeconds().toString().padStart(2, '0'),
  ].join(':');

  return { fecha, hora };
}

async function rowsForPhone(companyId: string, phone: string, transaction?: Transaction) {
  const digits = lastPhoneDigits(phone);
  if (digits.length < 7) return [];
  const rows = await Conversations.findAll({
    where: { companyId, phone: { [Op.like]: `%${digits}` } },
    order: [['id', 'DESC']],
    transaction,
  });
  return rows.filter((row) => lastPhoneDigits(row.phone) === digits);
}

export async function phoneConversationState(
  companyId: string,
  phone: string,
  transaction?: Transaction
): Promise<{ paused: boolean; hasBotMessage: boolean; lastUserText: string; lastBotText: string }> {
  const rows = await rowsForPhone(companyId, phone, transaction);
  return {
    paused: rows[0]?.baja_logica === true,
    hasBotMessage: rows.some((row) => row.from === 'bot'),
    lastUserText: rows.find((row) => row.from === 'usuario')?.mensaje ?? '',
    lastBotText: rows.find((row) => row.from === 'bot')?.mensaje ?? '',
  };
}

export async function countUserMessages(companyId: string, phone: string): Promise<number> {
  const rows = await rowsForPhone(companyId, phone);
  return rows.filter((row) => row.from === 'usuario').length;
}

export async function setConversationPaused(
  companyId: string,
  phone: string,
  paused: boolean
): Promise<number> {
  const rows = await rowsForPhone(companyId, phone);
  if (rows.length === 0) return 0;
  await Conversations.update({ baja_logica: paused }, { where: { id: rows.map((row) => row.id) } });
  return rows.length;
}

export async function recordConversationMessage(
  {
    companyId,
    phone,
    mensaje,
    from,
    transaction,
  }: {
    companyId: string;
    phone: string;
    mensaje: string;
    from: ConversationFromRole;
    transaction?: Transaction;
  }
): Promise<Conversations> {
  const { fecha, hora } = getConversationDatePartsForRecord();
  const { paused } = await phoneConversationState(companyId, phone, transaction);
  return Conversations.create(
    {
      companyId,
      phone,
      mensaje,
      from,
      fecha,
      hora: hora as unknown as Date,
      baja_logica: paused,
    },
    transaction ? { transaction } : undefined
  );
}
