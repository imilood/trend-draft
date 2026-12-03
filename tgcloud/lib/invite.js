// The invite card sent to friends (used for prepared messages and for inline mode).
import { REFERRAL_POINTS } from './config.js';
export const inviteText = (name) => `${name} invites you to Trend Draft: pick 3 coins you think will trend on CoinGecko, in 1-hour, 4-hour, daily and weekly contests. Free, no wallet, just bragging rights.`;
export function inviteCard(link, base, name, id) {
  const photo = new URL('invite.jpg', base).href;
  void REFERRAL_POINTS;
  return { type: 'photo', id, photo_url: photo, thumbnail_url: photo, photo_width: 640, photo_height: 360, title: 'Join me on Trend Draft', description: 'Free coin-trend game', caption: inviteText(name), reply_markup: { inline_keyboard: [[{ text: 'Play Trend Draft', url: link }]] } };
}
