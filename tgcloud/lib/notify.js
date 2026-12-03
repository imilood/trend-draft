// Outbox: results and reminders are queued in the database and sent a few per invocation (no long-running process, no timers).
import { api, BotApiError } from 'sdk';
import { all, get, run } from './db.js';
import { now, cutoffMs } from './clock.js';
import { appUrl, shareLink, shareUrl, playKeyboard } from './links.js';
import { getCoin, rankOnDay } from './store.js';
import { parseKey } from './contests.js';

export const fmtLeft = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}h ${m % 60}m`; };

export async function enqueue(userId, kind, dedupe, body) {
  await run`INSERT OR IGNORE INTO outbox(user_id,kind,dedupe,body,created_at) VALUES(${userId},${kind},${dedupe},${JSON.stringify(body)},${now()})`;
}

export async function resultMessage(userId, date, score, refCode) {
  const lines = [];
  for (const p of score.picks) {
    const c = await getCoin(p.coinId);
    const name = c ? `${c.name} (${c.symbol})` : p.coinId;
    lines.push(p.hit ? `✓ ${name} — trended, best #${p.bestRank}, +${p.points}` : `✗ ${name} — did not trend`);
  }
  const rk = await rankOnDay(userId, date);
  const ct = parseKey(date).contest;
  const label = ct.id === '1d' ? date : `${ct.label} contest, ${date.slice(date.indexOf(':') + 1).replace('T', ' ')} UTC`;
  const text = `Results for ${label}\n${score.hits}/${score.picks.length} coins trended · ${score.total} points${rk ? ` · #${rk.rank} of ${rk.of}` : ''}${score.streak > 1 ? `\n${score.streak}-round streak` : ''}\n\n${lines.join('\n')}\n\nThe next round is open.`;
  const url = await appUrl();
  const row1 = url ? [{ text: 'Draft for tomorrow', web_app: { url } }] : [];
  const share = shareUrl(await shareLink(refCode), `I scored ${score.total} points on Trend Draft (${score.hits}/${score.picks.length} coins trended). Beat me!`);
  return { text, buttons: [...(row1.length ? [row1] : []), [{ text: 'Share result', url: share }]] };
}

/** Queue "your results are in" messages for a freshly scored round. */
export async function queueResults(date, results) {
  for (const r of results) {
    const u = await get`SELECT ref_code, muted FROM users WHERE id=${r.userId}`;
    if (!u) continue;
    await enqueue(r.userId, 'result', `result:${date}:${r.userId}`, await resultMessage(r.userId, date, r.s, u.ref_code));
  }
}

/** One gentle reminder per day to recently active players who have not drafted yet. */
export async function queueReminders(open) {
  const since = now() - 14 * 86_400_000;
  const users = await all`SELECT id, ref_code FROM users WHERE muted=0 AND last_seen>${since} AND (last_reminder_date IS NULL OR last_reminder_date<>${open})
    AND id NOT IN (SELECT user_id FROM entries WHERE round_date=${open}) LIMIT 500`;
  const url = await appUrl();
  for (const u of users) {
    await enqueue(u.id, 'reminder', `reminder:${open}:${u.id}`, {
      text: `Tomorrow's draft closes in ${fmtLeft(cutoffMs(open) - now())}. Which 3 coins will trend?`,
      buttons: url ? [[{ text: 'Pick now', web_app: { url } }]] : [],
    });
    await run`UPDATE users SET last_reminder_date=${open} WHERE id=${u.id}`;
  }
  return users.length;
}

/** Send up to `max` queued messages. Blocked users are muted; a 429 stops the batch. */
export async function drainOutbox(max = 15) {
  const rows = await all`SELECT id, user_id, body, tries FROM outbox WHERE sent_at IS NULL AND tries<3 ORDER BY id LIMIT ${max}`;
  let sent = 0;
  for (const r of rows) {
    const b = JSON.parse(r.body);
    try {
      await api.sendMessage({ chat_id: r.user_id, text: b.text, ...(b.buttons?.length ? { reply_markup: { inline_keyboard: b.buttons } } : {}) });
      await run`UPDATE outbox SET sent_at=${now()} WHERE id=${r.id}`;
      sent++;
    } catch (e) {
      if (e instanceof BotApiError && (e.code === 403 || e.code === 400)) {
        await run`UPDATE users SET muted=1 WHERE id=${r.user_id}`; // blocked the bot or deleted the chat
        await run`UPDATE outbox SET sent_at=${now()}, tries=tries+1 WHERE id=${r.id}`;
      } else if (e instanceof BotApiError && e.code === 429) break;
      else await run`UPDATE outbox SET tries=tries+1 WHERE id=${r.id}`;
    }
  }
  return sent;
}
export { playKeyboard };
