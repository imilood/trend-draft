// Drives the bot handlers through the local shim and prints what the bot would send (JSON on the last line).
import { boot } from './load.mjs';
const tg = await boot();
globalThis.__tdNow = Date.parse('2026-12-05T10:00:00Z');
const status = {}; // channel status per user id, default member
globalThis.__tdApi = async (m, p) => (m === 'getChatMember' ? { status: status[p.user_id] ?? 'member' } : m === 'savePreparedInlineMessage' ? { id: 'PM1' } : { ok: true });
const calls = () => globalThis.__tdApiCalls.splice(0).filter((c) => c.method !== 'getChatMember');
const from = { id: 777, first_name: 'Ann', is_bot: false, language_code: 'en' };
const say = async (text, chat = { id: 777, type: 'private' }) => { await tg.handler('message', { message_id: 1, from, chat, text }); return calls(); };
const out = {};
await tg.lib('db').then(async (d) => d.run`UPDATE kv SET v=v WHERE 0`);
await tg.lib('store').then(async (S) => { await S.upsertUser({ id: 5, first_name: 'Inviter' }); });
const inviter = (await (await tg.lib('db')).get`SELECT ref_code FROM users WHERE id=5`).ref_code;
out.start = await say(`/start ref_${inviter}`);
out.todayEmpty = await say('/today');
await tg.endpoint('saveDraft', { coinIds: ['bitcoin', 'ethereum', 'solana'] }, from);
out.today = await say('/today@TrendDraftBot');
out.help = await say('/help');
out.invite = await say('/invite');
out.group = await say('/play', { id: -100, type: 'supergroup' });
out.ignored = await say('hello there');
await tg.handler('my_chat_member', { chat: { id: 777, type: 'private' }, new_chat_member: { status: 'kicked' } });
out.mutedAfterBlock = (await (await tg.lib('db')).get`SELECT muted FROM users WHERE id=777`).muted;
out.refBy = (await (await tg.lib('db')).get`SELECT ref_by FROM users WHERE id=777`).ref_by;
// channel gate
const out2 = {};
const outsider = { id: 888, first_name: 'Bob', is_bot: false };
status[888] = 'left';
out.gateStart = (await (async () => { await tg.handler('message', { message_id: 1, from: outsider, chat: { id: 888, type: 'private' }, text: `/start ref_${inviter}` }); return calls(); })());
out.gateRef = (await (await tg.lib('db')).get`SELECT ref_by FROM users WHERE id=888`).ref_by;
out.gateMe = await tg.endpoint('me', {}, outsider);
out.gateSave = await tg.endpoint('saveDraft', { coinIds: ['bitcoin', 'ethereum', 'solana'] }, outsider).then(() => 'accepted', (e) => e.parameters?.code);
out.gateStillOut = await tg.endpoint('checkMembership', {}, outsider);
status[888] = 'member';
globalThis.__tdNow += 30_000;
await tg.handler('callback_query', { id: 'cb1', data: 'gate_check', from: outsider, message: { chat: { id: 888, type: 'private' } } });
out.gateCb = calls().map((c) => c.method);
out.gateIn = await tg.endpoint('checkMembership', {}, outsider);
out.gateMeIn = (await tg.endpoint('me', {}, outsider)).gate;
out.gateSaveIn = await tg.endpoint('saveDraft', { coinIds: ['bitcoin', 'ethereum', 'solana'] }, outsider).then((r) => r.ok, (e) => e.parameters?.code);
// invite: prepared message + inline mode
out.share = await tg.endpoint('prepareShare', {}, from).then((r) => ({ id: r.id, link: r.link }), (e) => e.parameters?.code);
out.shareCall = calls().find((c) => c.method === 'savePreparedInlineMessage')?.params.result.reply_markup.inline_keyboard[0][0];
await tg.handler('inline_query', { id: 'iq1', from, query: '' });
out.inline = calls().find((c) => c.method === 'answerInlineQuery')?.params.results.map((r) => r.type);
out.refStats = (await tg.endpoint('me', {}, { id: 5, first_name: 'Inviter' })).referral;
console.log('BOTJSON:' + JSON.stringify(out));
