// Telegram Mini App authentication: validate the signed initData the client sends (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.ts';
import * as R from './rounds.ts';

export interface TgUser { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string }

export function validateInitData(initData: string, botToken: string, maxAgeSec = 7 * 86400): { user: TgUser; startParam?: string } | null {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = createHmac('sha256', secret).update(dcs).digest('hex');
  const a = Buffer.from(calc, 'hex'), b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const authDate = Number(params.get('auth_date') ?? 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  try { const user = JSON.parse(params.get('user') ?? 'null') as TgUser | null; if (!user?.id) return null; return { user, startParam: params.get('start_param') ?? undefined }; } catch { return null; }
}

declare module 'express-serve-static-core' { interface Request { userId?: number } }

/** Express middleware: sets req.userId. In DEV_AUTH mode a header "x-dev-user: 123:Name" is accepted (never in production). */
export function requireUser(req: Request, res: Response, next: NextFunction) {
  const init = req.header('x-tg-init-data');
  if (init && config.botToken) {
    const v = validateInitData(init, config.botToken);
    if (!v) return void res.status(401).json({ error: 'bad_init_data' });
    R.upsertUser(v.user, v.startParam);
    req.userId = v.user.id;
    return next();
  }
  const dev = req.header('x-dev-user');
  if (config.devAuth && dev) {
    const [id, ...name] = dev.split(':');
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid <= 0) return void res.status(401).json({ error: 'bad_dev_user' });
    R.upsertUser({ id: uid, first_name: name.join(':') || `Dev${uid}` }, req.header('x-dev-ref'));
    req.userId = uid;
    return next();
  }
  res.status(401).json({ error: 'unauthorized' });
}
