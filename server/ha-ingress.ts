/**
 * The Home Assistant sidebar (ingress). HA's proxy says who is looking in
 * `X-Remote-User-Id`. Believed only when the HA app switched it on
 * (BURROW_HA_INGRESS=1) and the request came from the ingress proxy's own
 * address, so no other caller can claim to be anyone. Kept apart from
 * ha-users.ts so auth.ts can ask it without importing the seed.
 */
import type { DB } from './db.ts';
import type { User } from './auth.ts';

/** Where HA's Supervisor runs its ingress proxy from. */
export const INGRESS_IP = '172.30.32.2';

export const haIngressOn = () => process.env.BURROW_HA_INGRESS === '1';

export function userForHa(db: DB, haUserId: string): User | null {
  // guests: returns no other person's name: the one person signing in
  return db.query<User, [string]>('SELECT * FROM users WHERE ha_user_id = ? AND disabled_at IS NULL').get(haUserId) ?? null;
}

const ingress = new WeakSet<Request>();

/** Called once per request with the socket's address: marks a request HA's ingress proxy sent. */
export function markIngress(req: Request, ip: string): void {
  if (haIngressOn() && ip.replace(/^::ffff:/, '') === INGRESS_IP) ingress.add(req);
}

export const viaIngress = (req: Request) => ingress.has(req);

/** The HA user HA's proxy says is looking, on an ingress request only. */
export function ingressHaUser(req: Request): string | null {
  if (!ingress.has(req)) return null;
  return req.headers.get('x-remote-user-id')?.trim() || null;
}

/** The sidebar's path prefix (`/api/hassio_ingress/<token>`), or '' outside it. */
export function ingressPath(req: Request): string {
  if (!ingress.has(req)) return '';
  const path = req.headers.get('x-ingress-path')?.trim() ?? '';
  return /^\/api\/hassio_ingress\/[A-Za-z0-9_-]+$/.test(path) ? path : '';
}

