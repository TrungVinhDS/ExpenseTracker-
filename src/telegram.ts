// Telegram Bot API calls.
export type Button = { text: string; callback_data?: string; url?: string };
export type Keyboard = Button[][];

export async function tg(token: string, method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error('telegram', method, res.status, await res.text());
  return res;
}

export const send = (token: string, chatId: number, text: string, keyboard?: Keyboard) =>
  tg(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });

export const edit = (token: string, chatId: number, messageId: number, text: string, keyboard?: Keyboard) =>
  tg(token, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: keyboard ?? [] },
  });

export const answer = (token: string, callbackId: string, text?: string) =>
  tg(token, 'answerCallbackQuery', { callback_query_id: callbackId, ...(text ? { text } : {}) });

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const vnd = (n: number) => new Intl.NumberFormat('en-US').format(n) + ' VND';
