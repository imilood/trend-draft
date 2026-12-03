// One-tap invite: a prepared inline message (logo card + "Play" button with the player's referral link) for Telegram.WebApp.shareMessage.
import { api } from 'sdk';
import { player, EndpointError } from '../lib/endpoint.js';
import { shareLink, appUrl } from '../lib/links.js';
import { inviteCard } from '../lib/invite.js';

export default player(async (_in, { user }) => {
  const link = await shareLink(user.ref_code);
  const base = (await appUrl()) || 'https://play.funway.site/';
  try {
    const r = await api.savePreparedInlineMessage({ user_id: user.id, result: inviteCard(link, base, user.first_name, 'prepared'), allow_user_chats: true, allow_group_chats: true, allow_bot_chats: false, allow_channel_chats: false });
    if (!r?.id) throw new Error('no id');
    return { id: r.id, link };
  } catch (e) { throw new EndpointError('Sharing is unavailable right now', { code: 'share_unavailable', detail: String(e?.description ?? e?.message ?? e).slice(0, 100) }); }
});
