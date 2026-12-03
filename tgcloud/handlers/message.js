// The Mini App does the playing; the bot onboards, answers a few commands and shares.
import { api } from 'sdk';

import { now, openRoundDate, liveRoundDate, addDays, cutoffMs } from '../lib/clock.js';
import * as S from '../lib/store.js';
import { tick } from '../lib/tick.js';
import { shareLink, shareUrl, playKeyboard } from '../lib/links.js';
import { fmtLeft, resultMessage } from '../lib/notify.js';
import { REFERRAL_POINTS, REFERRAL_CAP } from '../lib/config.js';
import { isMember, joinKeyboard, JOIN_TEXT } from '../lib/gate.js';

const reply = (chatId, text, kb) => api.sendMessage({ chat_id: chatId, text, ...(kb ? { reply_markup: kb } : {}), link_preview_options: { is_disabled: true } });

export default async function (message) {
  const text = String(message.text ?? '').trim();
  if (!message.from || message.from.is_bot || !text.startsWith('/')) return;
  const [rawCmd, ...rest] = text.split(/\s+/);
  const cmd = rawCmd.slice(1).split('@')[0].toLowerCase();
  const arg = rest.join(' ');
  const chat = message.chat;
  const u = await S.upsertUser(message.from, cmd === 'start' && arg.startsWith('ref_') ? arg : null);
  // the referral above is recorded before the gate; everything else needs channel membership
  if (!(await isMember(u.id))) return reply(chat.id, JOIN_TEXT, joinKeyboard());
  try { await tick({ maxSend: 5 }); } catch { /* the tick must never break a command */ }
  const open = openRoundDate();
  const left = fmtLeft(cutoffMs(open) - now());

  if (cmd === 'start') {
    const draft = await S.getDraft(u.id, open);
    return reply(chat.id,
      `Welcome to Trend Draft, ${message.from.first_name}!\n\n` +
      `The game takes 30 seconds a day:\n` +
      `1. Pick 3 coins you think will show up on CoinGecko's trending list tomorrow.\n` +
      `2. We lock picks at 00:00 UTC and post a fingerprint of everyone's picks on Solana, so nobody can cheat.\n` +
      `3. Next day you score points for every coin that trended. Rare picks earn bonus points.\n\n` +
      `It is free. No money, no crypto wallet needed.\n\n` +
      (draft ? `You already have picks in for tomorrow. Round locks in ${left}.` : `Tomorrow's round locks in ${left}.`),
      await playKeyboard(chat.type, "Play today's draft", u.ref_code));
  }
  if (cmd === 'play') return reply(chat.id, 'Open the game:', await playKeyboard(chat.type, 'Play now', u.ref_code));
  if (cmd === 'help') return reply(chat.id,
    "Trend Draft rules\n\n• Draft 3 coins per day for tomorrow (UTC).\n• +100 for every coin that appears on CoinGecko's trending list, up to +50 for a high rank.\n• Contrarian bonus: up to +50% when few other players picked the same coin.\n• Perfect draft (3/3) +50. Streak bonus +10 per extra day in a row (max +50).\n• Invite friends: +30 season points for each friend who plays.\n\nCommands: /play /today /results /board /invite /mute /unmute\nData by CoinGecko.");
  if (cmd === 'today') {
    const d = await S.getDraft(u.id, open);
    if (!d) return reply(chat.id, `No picks yet for ${open}. Locks in ${left}.`, await playKeyboard(chat.type, 'Play now', u.ref_code));
    const names = (await S.coinsByIds(d.coinIds)).map((c) => `${c.name} (${c.symbol})`).join(', ');
    return reply(chat.id, `Your picks for ${open}: ${names}\nLocks in ${left}. You can change them until then.`, await playKeyboard(chat.type, 'Edit picks', u.ref_code));
  }
  if (cmd === 'results') {
    for (const date of [addDays(liveRoundDate(), -1), addDays(liveRoundDate(), -2)]) {
      const sc = await S.savedScore(u.id, date);
      if (sc) { const m = await resultMessage(u.id, date, sc, u.ref_code); return reply(chat.id, m.text, { inline_keyboard: m.buttons }); }
    }
    return reply(chat.id, 'No finished round yet. Results arrive a few minutes after 00:00 UTC.');
  }
  if (cmd === 'board') {
    const season = arg.toLowerCase().includes('season');
    const date = addDays(liveRoundDate(), -1);
    const rows = season ? await S.seasonBoard(liveRoundDate(), 10) : await S.dailyBoard(date, 10);
    if (!rows.length) return reply(chat.id, 'No scores yet. The first results land after 00:00 UTC.', await playKeyboard(chat.type, 'Join the game', u.ref_code));
    return reply(chat.id, `${season ? 'Season' : `Daily ${date}`} leaderboard\n\n` + rows.map((r) => `${r.rank}. ${r.name} - ${r.total}`).join('\n'), await playKeyboard(chat.type, 'Join the game', u.ref_code));
  }
  if (cmd === 'invite') {
    const st = await S.referralStats(u.id);
    const link = await shareLink(u.ref_code);
    return reply(chat.id, `Your invite link:\n${link}\n\nYou get +${REFERRAL_POINTS} season points when a friend plays their first round (max ${REFERRAL_CAP}). Invited so far: ${st.invited}.`,
      { inline_keyboard: [[{ text: 'Share with friends', url: shareUrl(link, `${message.from.first_name} invites you to Trend Draft: pick 3 coins you think will trend on CoinGecko tomorrow. Free, no money, just bragging rights.`) }]] });
  }
  if (cmd === 'mute') { await S.setMuted(u.id, true); return reply(chat.id, 'Daily reminders are off. You will still get your results. /unmute to turn them back on.'); }
  if (cmd === 'unmute') { await S.setMuted(u.id, false); return reply(chat.id, 'Reminders are on.'); }
}
