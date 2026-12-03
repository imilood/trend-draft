import { APP_URL, BOT_USERNAME, SOLANA_CLUSTER } from './config.js';
import { kvGet } from './db.js';

export const appUrl = async () => (await kvGet('app_url')) || APP_URL;
export const miniAppShort = async () => (await kvGet('miniapp_short')) || ''; // BotFather "Main Mini App" short name, if any

/** Invite link. With a Main Mini App configured the link opens the app directly; otherwise it starts the bot with the ref. */
export async function shareLink(refCode) {
  const short = await miniAppShort();
  if ((await kvGet('main_app')) === '1') return `https://t.me/${BOT_USERNAME}?startapp=ref_${refCode}`; // bot has a Main Mini App: opens the game directly
  if (short) return `https://t.me/${BOT_USERNAME}/${short}?startapp=ref_${refCode}`;
  return `https://t.me/${BOT_USERNAME}?start=ref_${refCode}`;
}
export const shareUrl = (link, text) => `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;

export const explorerTx = (sig, cluster = SOLANA_CLUSTER) => `https://explorer.solana.com/tx/${sig}${cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`}`;

/** Inline keyboard with a button that opens the Mini App (web_app in private chats, a t.me link elsewhere). */
export async function playKeyboard(chatType, label, refCode) {
  const url = await appUrl();
  if (url && chatType === 'private') return { inline_keyboard: [[{ text: label, web_app: { url } }]] };
  const link = await shareLink(refCode ?? 'x');
  return { inline_keyboard: [[{ text: label, url: refCode ? link : `https://t.me/${BOT_USERNAME}?start=play` }]] };
}
