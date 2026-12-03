// "I've joined" button of the channel gate.
import { api } from 'sdk';
import { isMember, joinKeyboard, JOIN_TEXT } from '../lib/gate.js';
import { playKeyboard } from '../lib/links.js';
import * as S from '../lib/store.js';

export default async function (cq) {
  if (cq.data !== 'gate_check') return api.answerCallbackQuery({ callback_query_id: cq.id });
  const ok = await isMember(cq.from.id, { force: true });
  if (!ok) return api.answerCallbackQuery({ callback_query_id: cq.id, text: 'You have not joined the channel yet.', show_alert: true });
  await api.answerCallbackQuery({ callback_query_id: cq.id, text: 'Welcome aboard!' });
  const u = await S.getUser(cq.from.id);
  const chat = cq.message?.chat;
  if (chat) await api.sendMessage({ chat_id: chat.id, text: "You're in! Tap to play today's draft.", reply_markup: await playKeyboard(chat.type, "Play today's draft", u?.ref_code) });
  void joinKeyboard; void JOIN_TEXT;
}
