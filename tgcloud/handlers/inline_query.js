// Inline mode (needs BotFather /setinline): typing @TrendDraftBot in any chat offers the invite card with the player's own referral link.
import { api } from 'sdk';
import * as S from '../lib/store.js';
import { shareLink, appUrl } from '../lib/links.js';
import { inviteCard, inviteText } from '../lib/invite.js';

export default async function (q) {
  const u = await S.upsertUser(q.from, null);
  const link = await shareLink(u.ref_code);
  const base = (await appUrl()) || 'https://play.funway.site/';
  const card = inviteCard(link, base, q.from.first_name ?? 'A friend', 'invite');
  const article = { type: 'article', id: 'invite-text', title: 'Invite friends to Trend Draft', description: 'Send your personal invite link', thumbnail_url: new URL('logo.png', base).href,
    input_message_content: { message_text: `${inviteText(q.from.first_name ?? 'A friend')}\n\n${link}` }, reply_markup: card.reply_markup };
  await api.answerInlineQuery({ inline_query_id: q.id, results: [card, article], cache_time: 0, is_personal: true });
}
