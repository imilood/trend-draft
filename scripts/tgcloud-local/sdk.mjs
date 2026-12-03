// Local stand-in for the Telegram Serverless `sdk` module: SQLite via node:sqlite, recorded Bot API calls, hookable fetch.
import { DatabaseSync } from 'node:sqlite';
import { sql } from './sdk-db.mjs';
export { InputFile } from './files.mjs';

let sqlite = null;
export function openDb(file = ':memory:') {
  sqlite?.close();
  sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF; PRAGMA busy_timeout = 5000;');
  return sqlite;
}
export const rawDb = () => (sqlite ??= openDb(process.env.TG_LOCAL_DB || ':memory:'));
const norm = (q, params) => (typeof q === 'string' ? { text: q.replace(/:(\w+)/g, '?'), params: Object.values(params ?? {}) } : q);

export const db = {
  async all(q, p) { const s = norm(q, p); return rawDb().prepare(s.text).all(...s.params).map((r) => ({ ...r })); },
  async get(q, p) { const s = norm(q, p); const r = rawDb().prepare(s.text).get(...s.params); return r ? { ...r } : null; },
  async values(q, p) { const s = norm(q, p); return rawDb().prepare(s.text).setReturnArrays(true).all(...s.params); },
  async run(q, p) {
    const s = norm(q, p);
    const st = rawDb().prepare(s.text);
    if (/\breturning\b/i.test(s.text)) { const rows = st.all(...s.params); return { rowsAffected: rows.length, lastInsertRowid: 0, rows }; }
    const r = st.run(...s.params);
    return { rowsAffected: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid), rows: [] };
  },
};

export class BotApiError extends Error { constructor(code, description, method, parameters) { super(description); this.code = code; this.description = description; this.method = method; this.parameters = parameters; } }
export class EndpointError extends Error { constructor(description, parameters) { super(description); this.description = description; this.parameters = parameters; } }

/** Every Bot API call is recorded in globalThis.__tdApiCalls; globalThis.__tdApi?.(method, params) may return a result or throw BotApiError. */
export const api = new Proxy({}, {
  get: (_t, method) => async (params = {}) => {
    (globalThis.__tdApiCalls ??= []).push({ method: String(method), params });
    return globalThis.__tdApi ? globalThis.__tdApi(String(method), params) : { ok: true };
  },
});

export const fetch = (url, opts) => {
  if (!globalThis.__tdFetch) throw new Error('no fetch hook installed in the local shim: ' + url);
  return globalThis.__tdFetch(url, opts);
};
export { sql };
