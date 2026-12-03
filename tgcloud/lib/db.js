// Raw-SQL helpers over the platform `db`. Rows come back keyed by SQL column name, numbers as numbers (no mode conversion).
import { db } from 'sdk';
import { sql } from 'sdk/db';

export const all = (s, ...v) => db.all(sql(s, ...v));
export const get = async (s, ...v) => (await db.get(sql(s, ...v))) ?? undefined;
export const run = (s, ...v) => db.run(sql(s, ...v));

export const kvGet = async (k) => (await get`SELECT v FROM kv WHERE k=${k}`)?.v;
export const kvSet = (k, v) => run`INSERT INTO kv(k,v) VALUES(${k},${String(v)}) ON CONFLICT(k) DO UPDATE SET v=excluded.v`;
