// Telegram bot (grammY, long polling). The Mini App does the playing; the bot onboards, notifies and shares.
import { Bot, InlineKeyboard, InputFile, GrammyError } from 'grammy';
import { config } from './config.ts';
import { db } from './db.ts';
import { now, openRoundDate, liveRoundDate, addDays, cutoffMs } from './clock.ts';
import * as R from './rounds.ts';
import { resultCard, boardCard } from './cards.ts';
import { shareLink } from './api.ts';
import { hooks } from './scheduler.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtLeft = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}h ${m % 60}m`; };

export function createBot(): Bot | null {
  if (!config.botToken) return null;
  const bot = new Bot(config.botToken);
  const webAppUrl = config.publicUrl && config.publicUrl.startsWith('https://') ? config.publicUrl : '';

  const playKeyboard = (chatType: string, label = 'Play today\'s draft', refCode?: string) => {
    const kb = new InlineKeyboard();
    if (webAppUrl && chatType === 'private') kb.webApp(label, webAppUrl);
    else if (config.botUsername) kb.url(label, config.miniAppShortName ? `https://t.me/${config.botUsername}/${config.miniAppShortName}${refCode ? `?startapp=ref_${refCode}` : ''}` : `https://t.me/${config.botUsername}?start=${refCode ? 'ref_' + refCode : 'play'}`);
    return kb;
  };
  const inviteText = (name: string) => `${name} invites you to Trend Draft: pick 3 coins you think will trend on CoinGecko tomorrow. Free, no money, just bragging rights.`;
  const shareKb = (refCode: string, text: string) => new InlineKeyboard().url('Share with friends', `https://t.me/share/url?url=${encodeURIComponent(shareLink(refCode))}&text=${encodeURIComponent(text)}`);

  bot.command('start', async (ctx) => {
    const from = ctx.from!;
    const payload = ctx.match?.toString().trim();
    const u = R.upsertUser(from, payload?.startsWith('ref_') ? payload : null);
    const open = openRoundDate();
    const left = fmtLeft(cutoffMs(open) - now());
    const draft = R.getDraft(u.id, open);
    await ctx.reply(
      `Welcome to Trend Draft, ${from.first_name}!\n\n` +
      `The game takes 30 seconds a day:\n` +
      `1. Pick 3 coins you think will show up on CoinGecko's trending list tomorrow.\n` +
      `2. We lock picks at 00:00 UTC and post a fingerprint of everyone's picks on Solana, so nobody can cheat.\n` +
      `3. Next day you score points for every coin that trended. Rare picks earn bonus points.\n\n` +
      `It is free. No money, no crypto wallet needed.\n\n` +
      (draft ? `You already have picks in for tomorrow. Round locks in ${left}.` : `Tomorrow's round locks in ${left}.`),
      { reply_markup: playKeyboard(ctx.chat.type) });
  });
  bot.command('play', (ctx) => ctx.reply('Open the game:', { reply_markup: playKeyboard(ctx.chat.type, 'Play now', R.upsertUser(ctx.from!).ref_code) }));
  bot.command('help', (ctx) => ctx.reply(
    'Trend Draft rules\n\n• Draft 3 coins per day for tomorrow (UTC).\n• +100 for every coin that appears on CoinGecko\'s trending list, up to +50 for a high rank.\n• Contrarian bonus: up to +50% when few other players picked the same coin.\n• Perfect draft (3/3) +50. Streak bonus +10 per extra day in a row (max +50).\n• Invite friends: +30 season points for each friend who plays.\n\nCommands: /play /today /results /board /invite /mute /unmute\nData by CoinGecko.'));
  bot.command('today', async (ctx) => {
    const u = R.upsertUser(ctx.from!);
    const open = openRoundDate();
    const d = R.getDraft(u.id, open);
    if (!d) return void ctx.reply(`No picks yet for ${open}. Locks in ${fmtLeft(cutoffMs(open) - now())}.`, { reply_markup: playKeyboard(ctx.chat.type) });
    const names = R.coinsByIds(d.coinIds).map((c) => `${c.name} (${c.symbol})`).join(', ');
    await ctx.reply(`Your picks for ${open}: ${names}\nLocks in ${fmtLeft(cutoffMs(open) - now())}. You can change them until then.`, { reply_markup: playKeyboard(ctx.chat.type, 'Edit picks') });
  });
  bot.command('results', async (ctx) => {
    const u = R.upsertUser(ctx.from!);
    for (const date of [addDays(liveRoundDate(), -1), addDays(liveRoundDate(), -2)]) {
      const img = await resultCard(u.id, date);
      if (img) return void ctx.replyWithPhoto(new InputFile(img, 'result.png'), { caption: `Your results for ${date}`, reply_markup: shareKb(u.ref_code, 'I played Trend Draft. Can you beat me?') });
    }
    await ctx.reply('No finished round yet. Results arrive a few minutes after 00:00 UTC.');
  });
  bot.command('board', async (ctx) => {
    const season = ctx.match?.toString().toLowerCase().includes('season');
    const date = addDays(liveRoundDate(), -1);
    const rows = season ? R.seasonBoard(liveRoundDate(), 10) : R.dailyBoard(date, 10);
    if (!rows.length) return void ctx.reply('No scores yet. The first results land after 00:00 UTC.', { reply_markup: playKeyboard(ctx.chat.type) });
    const img = await boardCard(season ? liveRoundDate() : date, season ? 'season' : 'daily');
    await ctx.replyWithPhoto(new InputFile(img, 'board.png'), { caption: rows.slice(0, 10).map((r) => `${r.rank}. ${r.name} - ${r.total}`).join('\n'), reply_markup: playKeyboard(ctx.chat.type, 'Join the game', R.upsertUser(ctx.from!).ref_code) });
  });
  bot.command('invite', async (ctx) => {
    const u = R.upsertUser(ctx.from!);
    const st = R.referralStats(u.id);
    await ctx.reply(`Your invite link:\n${shareLink(u.ref_code)}\n\nYou get +${R.REFERRAL_POINTS} season points when a friend plays their first round (max ${R.REFERRAL_CAP}). Invited so far: ${st.invited}.`, { reply_markup: shareKb(u.ref_code, inviteText(ctx.from!.first_name)) });
  });
  bot.command('mute', (ctx) => { R.setMuted(R.upsertUser(ctx.from!).id, true); return ctx.reply('Daily reminders are off. You will still get your results. /unmute to turn them back on.'); });
  bot.command('unmute', (ctx) => { R.setMuted(R.upsertUser(ctx.from!).id, false); return ctx.reply('Reminders are on.'); });

  async function safeSend(userId: number, fn: () => Promise<unknown>) {
    try { await fn(); } catch (e) {
      if (e instanceof GrammyError && (e.error_code === 403 || e.error_code === 400)) db.prepare('UPDATE users SET muted=1 WHERE id=?').run(userId); // blocked the bot
      else if (e instanceof GrammyError && e.error_code === 429) await sleep(((e.parameters?.retry_after ?? 5) + 1) * 1000);
      else console.warn('[bot] send failed', userId, (e as Error).message.slice(0, 100));
    }
    await sleep(60); // stay under Telegram's ~30 msg/s broadcast limit
  }

  hooks.onScored = async (date) => {
    const users = db.prepare('SELECT u.id, u.ref_code FROM scores s JOIN users u ON u.id=s.user_id WHERE s.round_date=?').all(date) as { id: number; ref_code: string }[];
    for (const u of users) {
      const sc = R.savedScore(u.id, date);
      if (!sc) continue;
      const img = await resultCard(u.id, date);
      if (!img) continue;
      await safeSend(u.id, () => bot.api.sendPhoto(u.id, new InputFile(img, 'result.png'), {
        caption: `Results for ${date}: ${sc.hits}/${sc.picks.length} trended, ${sc.total} points.${sc.streak > 1 ? ` ${sc.streak}-day streak!` : ''}\nTomorrow's round is open.`,
        reply_markup: (webAppUrl ? new InlineKeyboard().webApp('Draft for tomorrow', webAppUrl).row() : new InlineKeyboard()).url('Share result', `https://t.me/share/url?url=${encodeURIComponent(shareLink(u.ref_code))}&text=${encodeURIComponent(`I scored ${sc.total} points on Trend Draft (${sc.hits}/${sc.picks.length} coins trended). Beat me!`)}`),
      }));
    }
    console.log(`[bot] results sent to ${users.length} players for ${date}`);
  };
  hooks.onReminder = async (open) => {
    const since = now() - 14 * 86_400_000;
    const users = db.prepare(`SELECT id FROM users WHERE muted=0 AND last_seen>? AND (last_reminder_date IS NULL OR last_reminder_date<>?)
      AND id NOT IN (SELECT user_id FROM entries WHERE round_date=?)`).all(since, open, open) as { id: number }[];
    for (const u of users) {
      await safeSend(u.id, () => bot.api.sendMessage(u.id, `Tomorrow's draft closes in ${fmtLeft(cutoffMs(open) - now())}. Which 3 coins will trend?`, { reply_markup: webAppUrl ? new InlineKeyboard().webApp('Pick now', webAppUrl) : undefined }));
      db.prepare('UPDATE users SET last_reminder_date=? WHERE id=?').run(open, u.id);
    }
    console.log(`[bot] reminders sent: ${users.length}`);
  };

  bot.catch((err) => console.error('[bot] error', err.message));
  return bot;
}

export async function startBot(bot: Bot) {
  await bot.api.setMyCommands([
    { command: 'play', description: 'Open the game' }, { command: 'today', description: 'Your picks for tomorrow' },
    { command: 'results', description: 'Your latest result card' }, { command: 'board', description: 'Leaderboard (add "season")' },
    { command: 'invite', description: 'Invite friends' }, { command: 'help', description: 'Rules and scoring' },
  ]);
  if (config.publicUrl.startsWith('https://')) await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Play', web_app: { url: config.publicUrl } } });
  void bot.start({ drop_pending_updates: false, onStart: (me) => console.log(`[bot] @${me.username} is running`) });
}
