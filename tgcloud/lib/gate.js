// Channel gate: players must be members of the channel to use the bot and the Mini App.
// Membership comes from getChatMember (the bot is an admin of the channel) and is cached in the `members` table:
// members for 10 minutes, non-members for 15 seconds (so "I joined" works right away). A failing Bot API check never locks players out.
import { api, BotApiError } from 'sdk';
import { CHANNEL } from './config.js';
import { get, run } from './db.js';
import { now } from './clock.js';

export const CHANNEL_URL = `https://t.me/${CHANNEL.replace(/^@/, '')}`;
const MEMBER_TTL = 10 * 60_000, NON_MEMBER_TTL = 15_000;
const OK = new Set(['member', 'administrator', 'creator']);

export async function isMember(userId, { force = false } = {}) {
  const t = now();
  const c = await get`SELECT is_member, checked_at FROM members WHERE user_id=${userId}`;
  if (c && !force && t - c.checked_at < (c.is_member ? MEMBER_TTL : NON_MEMBER_TTL)) return !!c.is_member;
  let member;
  try {
    const r = await api.getChatMember({ chat_id: CHANNEL, user_id: userId });
    if (!r?.status) return true; // no usable answer (e.g. offline shim): do not lock anyone out
    member = OK.has(r.status) || (r.status === 'restricted' && r.is_member === true);
  } catch (e) {
    if (e instanceof BotApiError && e.code === 400 && /user not found|participant/i.test(e.description ?? '')) member = false;
    else { console.warn('[gate] getChatMember failed:', String(e?.description ?? e?.message ?? e).slice(0, 120)); return c ? !!c.is_member : true; }
  }
  await run`INSERT INTO members(user_id,is_member,checked_at) VALUES(${userId},${member ? 1 : 0},${t}) ON CONFLICT(user_id) DO UPDATE SET is_member=excluded.is_member, checked_at=excluded.checked_at`;
  return member;
}
export const gateInfo = (member) => ({ member, channel: CHANNEL, url: CHANNEL_URL });
export const joinKeyboard = () => ({ inline_keyboard: [[{ text: 'Join the channel', url: CHANNEL_URL }], [{ text: "I've joined", callback_data: 'gate_check' }]] });
export const JOIN_TEXT = `To play Trend Draft, join our channel ${CHANNEL} first (daily results, new contests and announcements). Then tap "I've joined".`;
