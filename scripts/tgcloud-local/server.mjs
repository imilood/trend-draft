// Local stand-in for "https://app<id>.tgcloud.ai/": serves web/dist and answers POST /api/<endpoint> by running tgcloud/endpoints/*.js
// on the local shim (SQLite via node:sqlite, offline CoinGecko). For development and screenshots only: there is no auth here,
// the caller is named by the x-dev-user header ("42:Alice"), like ?dev=42:Alice in the Mini App.
//   PORT=18431 TG_LOCAL_DB=/tmp/x.sqlite FAKE_NOW=2026-12-07T13:00:00Z node --import ./scripts/tgcloud-local/register.mjs scripts/tgcloud-local/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { boot } from './load.mjs';
import { EndpointError } from './sdk.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const dist = path.join(root, 'web/dist');
const port = Number(process.env.PORT ?? 8788);
if (process.env.FAKE_NOW) globalThis.__tdNow = Date.parse(process.env.FAKE_NOW);
const tg = await boot({ dbFile: process.env.TG_LOCAL_DB || ':memory:' });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  try {
    if (url.pathname === '/healthz') return send(200, { ok: true });
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      if (!/^[A-Za-z_]\w*$/.test(name) || name.startsWith('ci') || !fs.existsSync(path.join(root, 'tgcloud/endpoints', name + '.js'))) return send(404, { code: 'not_found' });
      const dev = String(req.headers['x-dev-user'] ?? '');
      const [id, ...nm] = dev.split(':');
      if (!id || Number.isNaN(Number(id))) return send(401, { code: 'UNAUTHORIZED', message: 'send x-dev-user: <id>:<name>' });
      const chunks = []; for await (const c of req) chunks.push(c);
      const input = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      const ref = req.headers['x-dev-ref'];
      try { return send(200, await tg.endpoint(name, input, { id: Number(id), first_name: nm.join(':') || 'Dev' }, ref ? { start_param: String(ref).startsWith('ref_') ? String(ref) : `ref_${ref}` } : {})); }
      catch (e) { if (e instanceof EndpointError) return send(400, { code: e.parameters?.code ?? 'ENDPOINT_ERROR', message: e.description }); throw e; }
    }
    let file = path.join(dist, path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { if (path.extname(url.pathname)) return send(404, 'not found', 'text/plain'); file = path.join(dist, 'index.html'); }
    send(200, fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream');
  } catch (e) { console.error(e); send(500, { code: 'internal' }); }
}).listen(port, () => console.log(`[local serverless] http://localhost:${port}`));
