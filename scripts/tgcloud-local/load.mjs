// Boot a fresh local "Serverless" instance: create tables from tgcloud/schema.js, install offline CoinGecko, return module loaders.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb, rawDb } from './sdk.mjs';
import { ddl } from './sdk-db.mjs';
import { installOfflineCoinGecko } from './fixtures.mjs';

const root = path.resolve(import.meta.dirname, '../../tgcloud');
const mod = (rel) => import(pathToFileURL(path.join(root, rel)).href);

export async function boot({ dbFile = ':memory:', offline = true } = {}) {
  openDb(dbFile);
  const schema = await mod('schema.js');
  for (const stmt of ddl(schema)) rawDb().exec(stmt);
  if (offline) installOfflineCoinGecko();
  return {
    schema,
    endpoint: async (name, input = {}, user = { id: 1, first_name: 'Dev' }, extra = {}) => (await mod(`endpoints/${name}.js`)).default(input, { initData: { user, ...extra } }),
    handler: async (name, payload) => (await mod(`handlers/${name}.js`)).default(payload, {}),
    lib: (name) => mod(`lib/${name}.js`),
  };
}
