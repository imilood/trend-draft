// Cloudflare Workers hosting: point the bot at the Worker (webhook + menu button). Never prints secrets.
//   node scripts/tg-setup-worker.mjs https://play.funway.site
import fs from 'node:fs'; import path from 'node:path';
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https:\/\/[\w.-]+$/.test(base)) { console.error('usage: node scripts/tg-setup-worker.mjs https://play.funway.site'); process.exit(1); }
const root = path.resolve(import.meta.dirname, '..');
const token = process.env.BOT_TOKEN ?? fs.readFileSync(path.join(root, '.secrets/telegram_bot_token'), 'utf8').trim();
const secret = process.env.WEBHOOK_SECRET ?? fs.readFileSync(path.join(root, '.secrets/webhook_secret'), 'utf8').trim();
const call = async (method, body) => {
  const r = await (await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  console.log(method, r.ok ? 'ok' : `FAILED: ${r.description}`);
};
await call('setWebhook', { url: `${base}/bot`, secret_token: secret, allowed_updates: ['message', 'my_chat_member', 'callback_query', 'inline_query'], drop_pending_updates: false, max_connections: 20 });
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url: `${base}/` } } });
