// Generates a self-contained async-arrow script for the Cloudflare MCP `execute` tool (no secrets printed; they are embedded in the generated file only).
//   node worker/gen-deploy.mjs schema|deploy > /tmp/x.js   (output path should be outside git; contains secrets for "deploy")
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root = path.resolve(import.meta.dirname, '..');
const stage = process.argv[2];
const D1 = process.env.D1_ID, SCRIPT = 'trend-draft', HOST = 'play.funway.site', ZONE = process.env.ZONE_ID;
if (stage === 'schema') {
  const sqlText = fs.readFileSync(path.join(root, 'worker/schema.sql'), 'utf8');
  console.log(`async()=>{const r=await cloudflare.request({method:'POST',path:\`/accounts/\${accountId}/d1/database/${D1}/query\`,body:{sql:${JSON.stringify(sqlText)}}});return r.result.map(x=>x.success)}`);
} else if (stage === 'deploy') {
  const dist = path.join(root, 'web/dist');
  const files = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dist);
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff: 'font/woff', woff2: 'font/woff2', jpg: 'image/jpeg', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
  const assets = files.map((p) => { const b64 = fs.readFileSync(p).toString('base64'); const ext = path.extname(p).slice(1); return { url: '/' + path.relative(dist, p).split(path.sep).join('/'), b64, type: MIME[ext] ?? 'application/octet-stream', size: fs.statSync(p).size, hash: crypto.createHash('sha256').update(b64 + ext).digest('hex').slice(0, 32) }; });
  const code = fs.readFileSync(path.join(root, 'worker/dist/worker.js'), 'utf8');
  const secrets = { BOT_TOKEN: fs.readFileSync(path.join(root, '.secrets/telegram_bot_token'), 'utf8').trim(), WEBHOOK_SECRET: fs.readFileSync(path.join(root, '.secrets/webhook_secret'), 'utf8').trim() };
  const solKey = path.join(root, '.secrets/solana_committer.json'); if (fs.existsSync(solKey)) secrets.SOLANA_SECRET_KEY = fs.readFileSync(solKey, 'utf8').trim();
  console.log(`async()=>{
const A=${JSON.stringify(assets)}; const CODE=${JSON.stringify(code)}; const SEC=${JSON.stringify(secrets)};
const manifest={}; for(const a of A) manifest[a.url]={hash:a.hash,size:a.size};
const s=await cloudflare.request({method:'POST',path:\`/accounts/\${accountId}/workers/scripts/${SCRIPT}/assets-upload-session\`,body:{manifest}});
let jwt=s.result.jwt; const out={needed:0};
for(const bucket of (s.result.buckets||[])){ const fd=new FormData(); for(const h of bucket){ const a=A.find(x=>x.hash===h); out.needed++; fd.append(h,new Blob([a.b64],{type:a.type}),h);} 
  const u=await cloudflare.request({method:'POST',path:\`/accounts/\${accountId}/workers/assets/upload\`,query:{base64:true},headers:{Authorization:'Bearer '+s.result.jwt},body:fd}); if(u.result&&u.result.jwt) jwt=u.result.jwt; }
const metadata={main_module:'worker.js',compatibility_date:'2026-11-01',compatibility_flags:['nodejs_compat'],observability:{enabled:true},
 assets:{jwt,config:{not_found_handling:'single-page-application',run_worker_first:['/api/*','/bot','/healthz']}},
 bindings:[{type:'assets',name:'ASSETS'},{type:'d1',name:'DB',id:'${D1}'},...Object.entries(SEC).map(([name,text])=>({type:'secret_text',name,text}))]};
const fd=new FormData(); fd.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'})); fd.append('worker.js',new Blob([CODE],{type:'application/javascript+module'}),'worker.js');
const p=await cloudflare.request({method:'PUT',path:\`/accounts/\${accountId}/workers/scripts/${SCRIPT}\`,body:fd}); out.script=p.success;
const c=await cloudflare.request({method:'PUT',path:\`/accounts/\${accountId}/workers/scripts/${SCRIPT}/schedules\`,body:[{cron:'*/10 * * * *'}]}); out.cron=c.result;
const d=await cloudflare.request({method:'PUT',path:\`/accounts/\${accountId}/workers/domains\`,body:{hostname:'${HOST}',service:'${SCRIPT}',zone_id:'${ZONE}',environment:'production'}}); out.domain=d.result&&d.result.hostname;
return out}`);
}
