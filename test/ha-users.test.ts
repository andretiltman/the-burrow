/**
 * Home Assistant users as the family's sign-in (server/ha-users.ts,
 * server/ha-ingress.ts): linking people through HA's person entities, the HA
 * sidebar naming who is looking, and HA's login page for a plain tab. Every
 * HA call goes to a fake.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, staticFile } from '../server/app.ts';
import { INGRESS_IP } from '../server/ha-ingress.ts';
import { setHaSocket, syncHaUsers } from '../server/ha-users.ts';
import { ingressDocument } from '../server/ingress-shim.ts';
import { rid } from '../server/lib/ids.ts';
import { seedUsers, userId } from '../server/seed.ts';

const ENV = ['BURROW_HASS_URL', 'BURROW_HASS_TOKEN', 'BURROW_HA_INGRESS', 'BURROW_HA_AUTH_URL', 'BURROW_HA_LOGIN_URL', 'BURROW_FAMILY_CONFIG'] as const;
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const realFetch = globalThis.fetch;
const dir = mkdtempSync(join(tmpdir(), 'burrow-ha-users-'));

const STATES = [
  { entity_id: 'person.alex', state: 'home', attributes: { user_id: 'ha-alex', friendly_name: 'Alex' } },
  { entity_id: 'person.maya', state: 'home', attributes: { user_id: 'ha-maya', friendly_name: 'Maya' } },
  { entity_id: 'person.grandma', state: 'away', attributes: { user_id: null } },
  { entity_id: 'light.kitchen', state: 'on', attributes: {} },
];

function fakeHa() {
  const calls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? String(init.body) : '' });
    if (url === 'http://ha.test:8123/api/states') return Response.json(STATES);
    if (url === 'http://ha.test:8123/auth/token') {
      const form = new URLSearchParams(String(init?.body));
      return form.get('code') === 'good-code' ? Response.json({ access_token: 'access-1', refresh_token: 'refresh-1' }) : new Response('{}', { status: 400 });
    }
    if (url === 'http://ha.test:8123/auth/revoke') return new Response(null, { status: 200 });
    throw new Error(`network reached outside the fake HA: ${url}`);
  }) as typeof fetch;
  setHaSocket(() => {
    const ws = {
      onmessage: null as ((e: { data: string }) => void) | null,
      onerror: null,
      send(raw: string) {
        const msg = JSON.parse(raw);
        const reply = msg.type === 'auth'
          ? (msg.access_token === 'access-1' ? { type: 'auth_ok' } : { type: 'auth_invalid' })
          : { type: 'result', id: msg.id, success: true, result: { id: 'ha-maya', name: 'Maya' } };
        queueMicrotask(() => ws.onmessage?.({ data: JSON.stringify(reply) }));
      },
      close() {},
    };
    queueMicrotask(() => ws.onmessage?.({ data: JSON.stringify({ type: 'auth_required' }) }));
    return ws as unknown as WebSocket;
  });
  return calls;
}

function house() {
  const app = createApp(join(dir, `${rid('ha')}.sqlite`));
  seedUsers(app.db);
  const session = (headers: Record<string, string>, ip = '192.168.1.20') =>
    app.fetch(new Request('http://burrow.local/api/session', { headers }), ip).then((r) => r.json());
  const linked = () => app.db.query<{ name: string; ha_user_id: string }, []>(
    'SELECT name, ha_user_id FROM users WHERE ha_user_id IS NOT NULL ORDER BY name').all();
  return { app, session, linked };
}

beforeEach(() => {
  for (const name of ENV) delete process.env[name];
  process.env.BURROW_HASS_URL = 'http://ha.test:8123';
  process.env.BURROW_HASS_TOKEN = 'supervisor-token';
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setHaSocket(null);
  for (const name of ENV) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('linking people to Home Assistant users', () => {
  test('person.<username> links each person; people HA does not know stay unlinked', async () => {
    fakeHa();
    const h = house();
    expect(await syncHaUsers(h.app.db)).toBe(2);
    expect(h.linked()).toEqual([{ name: 'Alex', ha_user_id: 'ha-alex' }, { name: 'Maya', ha_user_id: 'ha-maya' }]);
  });

  test('a link HA no longer has is dropped on the next sync', async () => {
    fakeHa();
    const h = house();
    h.app.db.query("UPDATE users SET ha_user_id = 'ha-gone' WHERE id = ?").run(userId('Leo'));
    await syncHaUsers(h.app.db);
    expect(h.linked().map((r) => r.name)).toEqual(['Alex', 'Maya']);
  });
});

describe('the Home Assistant sidebar', () => {
  test('HA\'s proxy names who is looking, and only from its own address with the app\'s switch on', async () => {
    fakeHa();
    const h = house();
    await syncHaUsers(h.app.db);
    const named = { 'x-remote-user-id': 'ha-maya', 'x-ingress-path': '/api/hassio_ingress/abc123' };
    expect((await h.session(named, INGRESS_IP)).user).toBeNull();
    process.env.BURROW_HA_INGRESS = '1';
    expect((await h.session(named, INGRESS_IP)).user).toMatchObject({ id: userId('Maya'), name: 'Maya' });
    expect((await h.session(named, `::ffff:${INGRESS_IP}`)).user).toMatchObject({ id: userId('Maya') });
    expect((await h.session(named, '192.168.1.20')).user).toBeNull();
    const nobody = await h.session({ 'x-remote-user-id': 'ha-stranger' }, INGRESS_IP);
    expect(nobody).toMatchObject({ user: null, sign_in: { ingress: true, unlinked: true } });
  });

  test('the page HA\'s sidebar asks for carries its prefix and the shim; any other page is as it was', () => {
    const html = '<!doctype html><html><head><link rel="icon" href="/favicon.svg"><script type="module" src="/assets/app.js"></script></head><body></body></html>';
    expect(ingressDocument(html, '')).toBe(html);
    const inside = ingressDocument(html, '/api/hassio_ingress/abc123');
    expect(inside).toContain('href="/api/hassio_ingress/abc123/favicon.svg"');
    expect(inside).toContain('src="/api/hassio_ingress/abc123/assets/app.js"');
    expect(inside).toContain('window.__BURROW_BASE__ = P;');
    expect(inside.indexOf('__BURROW_BASE__')).toBeLessThan(inside.indexOf('/assets/app.js'));
    expect(typeof staticFile).toBe('function');
  });

  test('a write through the sidebar passes the origin check on HA\'s own address', async () => {
    fakeHa();
    process.env.BURROW_HA_INGRESS = '1';
    const h = house();
    await syncHaUsers(h.app.db);
    const res = await h.app.fetch(new Request('http://172.30.33.5:7780/api/session', {
      method: 'DELETE',
      headers: { 'x-remote-user-id': 'ha-alex', origin: 'http://homeassistant.local:8123', host: '172.30.33.5:7780', 'x-forwarded-host': 'homeassistant.local:8123' },
    }), INGRESS_IP);
    expect(res.status).toBe(200);
  });
});

describe('Sign in with Home Assistant on a plain tab', () => {
  const on = () => {
    process.env.BURROW_HA_AUTH_URL = 'http://ha.test:8123';
    process.env.BURROW_HA_LOGIN_URL = 'http://homeassistant.local:8123';
  };
  const start = (h: ReturnType<typeof house>) =>
    h.app.fetch(new Request('http://burrow.local:7780/api/auth/ha/start', { headers: { host: 'burrow.local:7780' } }), '192.168.1.20');
  const callback = (h: ReturnType<typeof house>, query: string, cookie: string) =>
    h.app.fetch(new Request(`http://burrow.local:7780/api/auth/ha/callback?${query}`, {
      headers: { host: 'burrow.local:7780', cookie, 'sec-fetch-site': 'same-site' },
    }), '192.168.1.20');

  test('off until HA\'s address for the browser is set', async () => {
    fakeHa();
    const h = house();
    expect((await start(h)).status).toBe(404);
    expect((await h.session({})).sign_in).toBeUndefined();
  });

  test('start sends the browser to HA\'s login page with this address as the client and a state cookie', async () => {
    fakeHa();
    on();
    const h = house();
    expect((await h.session({})).sign_in).toEqual({ ha: true, ingress: false });
    const res = await start(h);
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location')!);
    expect(`${to.origin}${to.pathname}`).toBe('http://homeassistant.local:8123/auth/authorize');
    expect(to.searchParams.get('client_id')).toBe('http://burrow.local:7780/');
    expect(to.searchParams.get('redirect_uri')).toBe('http://burrow.local:7780/api/auth/ha/callback');
    expect(res.headers.get('set-cookie')).toContain(`burrow_ha_state=${to.searchParams.get('state')}`);
  });

  test('the way back opens a Burrow session for the linked person, keeps no HA token, and is audited', async () => {
    const calls = fakeHa();
    on();
    const h = house();
    await syncHaUsers(h.app.db);
    const res = await callback(h, 'code=good-code&state=s1', 'burrow_ha_state=s1');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/');
    const sid = res.headers.getSetCookie().find((c) => c.startsWith('burrow_sid='))!.split(';')[0]!;
    expect((await h.session({ cookie: sid })).user).toMatchObject({ id: userId('Maya') });
    expect(calls.some((c) => c.url === 'http://ha.test:8123/auth/revoke' && c.body.includes('refresh-1'))).toBe(true);
    expect(h.app.db.query("SELECT meta FROM audit_log WHERE action = 'session.login'").get()).toMatchObject({ meta: expect.stringContaining('home-assistant') });
  });

  test('a state that does not match, a bad code, or an unlinked HA user each come back to the sign-in page', async () => {
    fakeHa();
    on();
    const h = house();
    expect((await callback(h, 'code=good-code&state=s1', 'burrow_ha_state=other')).headers.get('location')).toBe('/?signin=ha_expired');
    expect((await callback(h, 'code=bad&state=s1', 'burrow_ha_state=s1')).headers.get('location')).toBe('/?signin=ha_failed');
    h.app.db.query("UPDATE users SET username = 'mayaX' WHERE id = ?").run(userId('Maya'));
    expect((await callback(h, 'code=good-code&state=s1', 'burrow_ha_state=s1')).headers.get('location')).toBe('/?signin=ha_unlinked');
    expect(h.app.db.query('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });
});
