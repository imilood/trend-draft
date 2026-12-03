// Cloudflare Workers implementation of the `sdk` module that tgcloud/ code imports: D1 as `db`, Bot API as `api`.
let ENV = null;
export const setEnv = (e) => { ENV = e; };
export class BotApiError extends Error { constructor(code, description, method, parameters) { super(description); this.code = code; this.description = description; this.method = method; this.parameters = parameters; } }
export class EndpointError extends Error { constructor(description, parameters) { super(description); this.description = description; this.parameters = parameters; } }
export class InputFile { constructor(bytes, name, opts) { this.bytes = bytes; this.name = name; this.type = opts?.type; } }
const stmt = (q) => ENV.DB.prepare(q.text).bind(...q.params);
export const db = {
  async all(q) { return (await stmt(q).all()).results ?? []; },
  async get(q) { return (await stmt(q).first()) ?? null; },
  async run(q) {
    if (/\breturning\b/i.test(q.text)) { const r = await stmt(q).all(); return { rowsAffected: r.results.length, lastInsertRowid: 0, rows: r.results }; }
    const r = await stmt(q).run();
    return { rowsAffected: r.meta?.changes ?? 0, lastInsertRowid: r.meta?.last_row_id ?? 0, rows: [] };
  },
};
export const api = new Proxy({}, {
  get: (_t, method) => async (params = {}) => {
    const r = await fetch(`https://api.telegram.org/bot${ENV.BOT_TOKEN}/${String(method)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) });
    const j = await r.json().catch(() => ({ ok: false, error_code: r.status, description: 'bad response' }));
    if (!j.ok) throw new BotApiError(j.error_code, j.description, String(method), j.parameters);
    return j.result;
  },
});
export const fetch = (...a) => globalThis.fetch(...a);
