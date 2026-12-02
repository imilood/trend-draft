import { config } from './config.ts';
import { buildApi } from './api.ts';
import { startScheduler } from './scheduler.ts';
import { createBot, startBot } from './bot.ts';
import { committerAddress } from './solana.ts';
import * as R from './rounds.ts';

const app = buildApi();
const bot = createBot();
app.listen(config.port, () => console.log(`[server] http://localhost:${config.port}  (cg plan: ${config.cgPlan}${config.cgOffline ? ', OFFLINE fixtures' : ''}, solana: ${config.solanaDisabled ? 'disabled' : config.solanaCluster})`));
if (bot) await startBot(bot); else console.log('[bot] BOT_TOKEN not set: running API + mini-app only');
if (!config.solanaDisabled) committerAddress().then((a) => console.log(`[solana] committer address: ${a}`)).catch((e) => console.warn('[solana]', e.message));
startScheduler();
console.log('[stats]', JSON.stringify(R.stats()));
