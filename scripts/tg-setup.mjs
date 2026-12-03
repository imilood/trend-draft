// After the first `tgcloud push` (it prints https://app<id>.tgcloud.ai/): point the bot at the Mini App.
//   node scripts/tg-setup.mjs https://app123456.tgcloud.ai/
// Reads the Bot API token from .secrets/telegram_bot_token (or BOT_TOKEN). Never prints it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const url = process.argv[2];
if (!/^https:\/\/app\d+\.tgcloud\.ai\/?$/.test(url ?? '')) { console.error('usage: node scripts/tg-setup.mjs https://app<id>.tgcloud.ai/'); process.exit(1); }
const root = path.resolve(import.meta.dirname, '..');
const token = process.env.BOT_TOKEN ?? fs.readFileSync(path.join(root, '.secrets/telegram_bot_token'), 'utf8').trim();
const call = async (method, body) => {
  const r = await (await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  console.log(method, r.ok ? 'ok' : `FAILED: ${r.description}`);
};
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Play', web_app: { url } } });
// the bot's "Open app" buttons use the same URL; store it in the app's kv table (needs TGCLOUD_TOKEN or a logged-in project)
const r = spawnSync('npx', ['tgcloud', 'run', 'endpoints/ciConfig', JSON.stringify({ app_url: url }), '--ctx', '{ initData: { user: { id: 0 } } }'], { cwd: root, encoding: 'utf8' });
console.log('ciConfig', r.status === 0 ? 'ok' : 'FAILED:\n' + (r.stdout + r.stderr).slice(-600));
