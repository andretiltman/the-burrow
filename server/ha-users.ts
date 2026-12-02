/**
 * Home Assistant users are the family's sign-in (the HA app: burrow/).
 *
 * - Linking: each person in the Burrow signs in as the HA user behind a
 *   `person.*` entity, `person.<username>` unless the family file names
 *   another (`haPerson`). The link is read from HA, never typed: `users.ha_user_id`.
 * - The HA sidebar (ingress): see ha-ingress.ts.
 * - A plain browser tab: "Sign in with Home Assistant" sends the person to HA's
 *   own login page (its IndieAuth flow, client id = this address) and back,
 *   and a normal Burrow session is opened for the HA user who came back.
 */
import type { DB } from './db.ts';
import { readFamilyConfig } from './seed.ts';

const SYNC_MS = 10 * 60_000;

const haUrl = () => (process.env.BURROW_HASS_URL || process.env.BURROW_HA_URL || '').replace(/\/+$/, '');
const haToken = () => process.env.BURROW_HASS_TOKEN || process.env.BURROW_HA_TOKEN || '';
/** HA's own address for the token exchange; the Supervisor's API proxy does not carry /auth. */
const authUrl = () => (process.env.BURROW_HA_AUTH_URL || haUrl()).replace(/\/+$/, '');
/** HA as the person's browser reaches it, for its login page. */
const loginUrl = () => (process.env.BURROW_HA_LOGIN_URL || '').replace(/\/+$/, '');

export const haLoginOn = () => loginUrl() !== '' && authUrl() !== '';

// ---- linking people to HA users ----

type PersonState = { entity_id: string; attributes?: { user_id?: unknown } };

/** Reads HA's person entities and links each Burrow person to their HA user. Returns how many are linked. */
export async function syncHaUsers(db: DB, fetchImpl: typeof fetch = fetch): Promise<number> {
  if (!haUrl() || !haToken()) return 0;
  const res = await fetchImpl(`${haUrl()}/api/states`, {
    headers: { authorization: `Bearer ${haToken()}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Home Assistant answered ${res.status} for its states`);
  const states = await res.json() as PersonState[];
  const haUserOf = new Map(states
    .filter((s) => s.entity_id.startsWith('person.') && typeof s.attributes?.user_id === 'string')
    .map((s) => [s.entity_id, s.attributes!.user_id as string]));
  let named = new Map<string, string>();
  try {
    named = new Map(readFamilyConfig().members.filter((m) => m.haPerson).map((m) => [m.username.toLowerCase(), m.haPerson!]));
  } catch {
    // No family file to read: everyone is person.<username>.
  }
  // guests: returns no other person's name: ids and usernames only, to link sign-ins
  const people = db.query<{ id: string; username: string | null }, []>('SELECT id, username FROM users').all();
  return db.transaction(() => {
    db.query('UPDATE users SET ha_user_id = NULL').run();
    let linked = 0;
    for (const person of people) {
      if (!person.username) continue;
      const username = person.username.toLowerCase();
      const entity = named.get(username) ?? `person.${username.replace(/[^a-z0-9_]/g, '_')}`;
      const haUser = haUserOf.get(entity);
      if (!haUser) continue;
      db.query('UPDATE users SET ha_user_id = ? WHERE id = ?').run(haUser, person.id);
      linked += 1;
    }
    return linked;
  })();
}

export function startHaUsers(db: DB): void {
  if (!haUrl() || !haToken()) return;
  const run = () => syncHaUsers(db).catch((error) => console.warn(`ha-users: ${error instanceof Error ? error.message : String(error)}`));
  void run();
  setInterval(run, SYNC_MS);
}


// ---- HA's login page, for a plain browser tab ----

export const HA_STATE_COOKIE = 'burrow_ha_state';

/** This Burrow's own address as the browser sees it: HA's client id and the way back. */
export function originOf(req: Request, secure: boolean): string {
  const host = req.headers.get('host') ?? new URL(req.url).host;
  return `${secure ? 'https' : 'http'}://${host}`;
}

export function haAuthorizeUrl(origin: string, state: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: `${origin}/`,
    redirect_uri: `${origin}/api/auth/ha/callback`,
    state,
  });
  return `${loginUrl()}/auth/authorize?${q}`;
}

/** Trades HA's one-time code for the HA user's id, then gives HA its tokens back: the Burrow keeps none. */
export async function haUserFromCode(code: string, origin: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const tokenRes = await fetchImpl(`${authUrl()}/auth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: `${origin}/` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenRes.ok) throw new Error(`Home Assistant refused the sign-in (${tokenRes.status})`);
  const tokens = await tokenRes.json() as { access_token: string; refresh_token?: string };
  try {
    return await currentHaUser(tokens.access_token);
  } finally {
    if (tokens.refresh_token) {
      await fetchImpl(`${authUrl()}/auth/revoke`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: tokens.refresh_token, action: 'revoke' }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
    }
  }
}

let socketFor: (url: string) => WebSocket = (url) => new WebSocket(url);
/** For tests: a fake HA websocket. */
export function setHaSocket(make: ((url: string) => WebSocket) | null): void {
  socketFor = make ?? ((url) => new WebSocket(url));
}

/** Asks HA's websocket who a fresh access token belongs to (`auth/current_user`). */
function currentHaUser(accessToken: string): Promise<string> {
  const url = `${authUrl().replace(/^http/, 'ws')}/api/websocket`;
  return new Promise((resolve, reject) => {
    const ws = socketFor(url);
    const done = (fn: () => void) => { clearTimeout(timer); try { ws.close(); } catch { /* already closed */ } fn(); };
    const timer = setTimeout(() => done(() => reject(new Error('Home Assistant did not say who signed in'))), 10_000);
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as { type: string; id?: number; success?: boolean; result?: { id?: string } };
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: accessToken }));
      else if (msg.type === 'auth_ok') ws.send(JSON.stringify({ id: 1, type: 'auth/current_user' }));
      else if (msg.type === 'auth_invalid') done(() => reject(new Error('Home Assistant refused the sign-in token')));
      else if (msg.type === 'result' && msg.id === 1) {
        const id = msg.success ? msg.result?.id : undefined;
        done(() => (id ? resolve(id) : reject(new Error('Home Assistant did not say who signed in'))));
      }
    };
    ws.onerror = () => done(() => reject(new Error('Home Assistant could not be reached')));
  });
}
