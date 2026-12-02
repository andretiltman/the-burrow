/**
 * HomeSchool on the wall and in the portal (server/modules/homeschool): the
 * kids' points and today's jobs come from the family's HomeSchool app, held in
 * memory; a tick from the wall or a phone is a Pending completion there.
 * Every HomeSchool call goes to a fake; nothing reaches the network.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.ts';
import { COOKIE } from '../server/auth.ts';
import { rid, sha256 } from '../server/lib/ids.ts';
import { refreshHomeSchool, resetHomeSchool } from '../server/modules/homeschool/source.ts';
import { seedUsers, userId } from '../server/seed.ts';

const WALL_IP = '192.0.2.42';
const ENV = ['BURROW_HOMESCHOOL_URL', 'BURROW_HOMESCHOOL_KEY', 'BURROW_DEMO_MODE', 'BURROW_WALL_NETS'] as const;
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const realFetch = globalThis.fetch;
const dir = mkdtempSync(join(tmpdir(), 'burrow-homeschool-'));

type Call = { method: string; url: string; auth: string | null; body: unknown };

/** A HomeSchool that knows Maya (one open job, one waiting) and Leo (nothing today). */
function fakeHomeSchool(opts: { status?: number; tickStatus?: number } = {}) {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization'), body });
    if (!url.startsWith('http://homeschool.test:5082/')) throw new Error(`network reached outside HomeSchool: ${url}`);
    if (url.includes('/completions')) return new Response(null, { status: opts.tickStatus ?? 201 });
    if (opts.status) return new Response('nope', { status: opts.status });
    return Response.json({
      date: '2026-12-02',
      children: [
        {
          childId: 'kid-maya', username: 'maya', displayName: 'Maya', avatarKey: 'fox',
          points: { balance: 240, totalEarned: 400, level: 3, levelFloor: 300, nextLevelAt: 600, streak: 4 },
          tasks: [
            { id: 'job-dogs', title: 'Feed the dogs', description: null, points: 10, recurrenceRule: 'FREQ=DAILY', createdByChild: false, date: '2026-12-02', status: 'Todo' },
            { id: 'job-bed', title: 'Make your bed', description: null, points: 5, recurrenceRule: 'FREQ=DAILY', createdByChild: false, date: '2026-12-02', status: 'Pending' },
          ],
        },
        {
          childId: 'kid-leo', username: 'leo', displayName: 'Leo', avatarKey: 'owl',
          points: { balance: 35, totalEarned: 35, level: 1, levelFloor: 0, nextLevelAt: 100, streak: 0 },
          tasks: [],
        },
        {
          childId: 'kid-kate', username: 'kate', displayName: 'Kate', avatarKey: 'cat',
          points: { balance: 0, totalEarned: 0, level: 1, levelFloor: 0, nextLevelAt: 100, streak: 0 },
          tasks: [],
        },
      ],
    });
  }) as typeof fetch;
  return calls;
}

function house() {
  const app = createApp(join(dir, `${rid('hs')}.sqlite`));
  seedUsers(app.db);
  const cookie = (name: string) => {
    const raw = `${rid('hssid')}${crypto.randomUUID().replaceAll('-', '')}`;
    app.db.query('INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
      .run(sha256(raw), userId(name), new Date().toISOString(), new Date(Date.now() + 3_600_000).toISOString(), 'homeschool-test');
    return `${COOKIE}=${raw}`;
  };
  const panel = async () => (await (await app.fetch(new Request('http://burrow.local/api/panel'), WALL_IP)).json()).blocks.homeschool;
  const wallTick = (body: unknown, ip = WALL_IP) =>
    app.fetch(new Request('http://burrow.local/api/panel/m/homeschool/tick', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }), ip);
  const portal = (name: string, path: string, body?: unknown) =>
    app.fetch(new Request(`http://burrow.local/api/m/homeschool${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { cookie: cookie(name), 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
  const audits = () => app.db.query<{ action: string; target: string; meta: string }, []>(
    "SELECT action, target, meta FROM audit_log WHERE action LIKE 'homeschool.%' ORDER BY id").all();
  return { app, panel, wallTick, portal, audits };
}

const configure = () => {
  process.env.BURROW_HOMESCHOOL_URL = 'http://homeschool.test:5082/';
  process.env.BURROW_HOMESCHOOL_KEY = 'wall-key';
  process.env.BURROW_WALL_NETS = '192.0.2.0/24';
};

beforeEach(() => {
  for (const name of ENV) delete process.env[name];
  resetHomeSchool();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const name of ENV) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
  resetHomeSchool();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('reading HomeSchool', () => {
  test('the wall shows every kid with points and today\'s jobs, matched to the Burrow person by username', async () => {
    configure();
    const calls = fakeHomeSchool();
    const h = house();
    await refreshHomeSchool();
    const board = await h.panel();
    expect(board.state).toBe('ok');
    expect(board.kids.map((k: { name: string; user_id: string | null }) => [k.name, k.user_id])).toEqual([
      ['Maya', userId('Maya')], ['Leo', userId('Leo')], ['Kate', null],
    ]);
    expect(board.kids[0].points).toEqual({ balance: 240, total_earned: 400, level: 3, streak: 4 });
    expect(board.kids[0].tasks).toEqual([
      { id: 'job-dogs', title: 'Feed the dogs', points: 10, status: 'Todo' },
      { id: 'job-bed', title: 'Make your bed', points: 5, status: 'Pending' },
    ]);
    expect(calls[0]!.url).toMatch(/^http:\/\/homeschool\.test:5082\/api\/integration\/family\?date=\d{4}-\d{2}-\d{2}$/);
    expect(calls[0]!.auth).toBe('Bearer wall-key');
  });

  test('HomeSchool not answering says so, and holds nothing old', async () => {
    configure();
    fakeHomeSchool({ status: 500 });
    const h = house();
    await refreshHomeSchool();
    expect(await h.panel()).toMatchObject({ state: 'offline', kids: [] });
  });

  test('unset with demo mode off: not set up, and HomeSchool is never asked', async () => {
    process.env.BURROW_DEMO_MODE = 'off';
    const calls = fakeHomeSchool();
    const h = house();
    await refreshHomeSchool();
    expect(await h.panel()).toMatchObject({ state: 'not_set_up', kids: [] });
    expect(calls).toEqual([]);
  });

  test('unset in demo mode: a board for the house\'s kids, in memory only', async () => {
    process.env.BURROW_DEMO_MODE = 'on';
    process.env.BURROW_WALL_NETS = '192.0.2.0/24';
    const calls = fakeHomeSchool();
    const h = house();
    const tables = () => h.app.db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'homeschool%'").get()!.n;
    const board = await h.panel();
    expect(board.state).toBe('ok');
    expect(board.kids.map((k: { name: string }) => k.name)).toEqual(['Maya', 'Leo', 'Nora', 'Eli']);
    const open = board.kids[0].tasks.find((t: { status: string }) => t.status === 'Todo');
    expect((await h.wallTick({ kid_id: board.kids[0].id, task_id: open.id })).status).toBe(200);
    const after = await h.panel();
    expect(after.kids[0].tasks.find((t: { id: string }) => t.id === open.id).status).toBe('Pending');
    expect(tables()).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe('ticking a job off at the wall', () => {
  test('a tap sends a Pending completion to HomeSchool for that kid and day, audited', async () => {
    configure();
    const calls = fakeHomeSchool();
    const h = house();
    await refreshHomeSchool();
    const res = await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-dogs' });
    expect(res.status).toBe(200);
    expect((await res.json()).state).toBe('sent');
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.url).toBe('http://homeschool.test:5082/api/integration/children/kid-maya/completions');
    expect(post.auth).toBe('Bearer wall-key');
    expect(post.body).toMatchObject({ choreTaskId: 'job-dogs' });
    expect(h.audits()).toEqual([{ action: 'homeschool.wall.tick', target: 'job-dogs', meta: JSON.stringify({ kid: 'kid-maya', outcome: 'sent' }) }]);
  });

  test('a job already waiting or approved is not sent again; HomeSchool\'s 409 is "already" too', async () => {
    configure();
    const calls = fakeHomeSchool({ tickStatus: 409 });
    const h = house();
    await refreshHomeSchool();
    expect(await (await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-bed' })).json()).toMatchObject({ state: 'already' });
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    expect(await (await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-dogs' })).json()).toMatchObject({ state: 'already' });
  });

  test('only the wall\'s own networks reach it, and an unknown job is a 404', async () => {
    configure();
    const calls = fakeHomeSchool();
    const h = house();
    await refreshHomeSchool();
    expect((await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-dogs' }, '203.0.113.9')).status).toBe(404);
    expect((await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-nope' })).status).toBe(404);
    expect((await h.wallTick({ kid_id: 'kid-maya' })).status).toBe(400);
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  test('HomeSchool failing the tick is a 502 the wall can say', async () => {
    configure();
    fakeHomeSchool({ tickStatus: 500 });
    const h = house();
    await refreshHomeSchool();
    expect((await h.wallTick({ kid_id: 'kid-maya', task_id: 'job-dogs' })).status).toBe(502);
  });
});

describe('the portal', () => {
  test('a parent sees every kid; a kid sees only themselves and ticks only their own', async () => {
    configure();
    const calls = fakeHomeSchool();
    const h = house();
    await refreshHomeSchool();
    expect((await (await h.portal('Alex', '/board')).json()).kids.map((k: { name: string }) => k.name)).toEqual(['Maya', 'Leo', 'Kate']);
    expect((await (await h.portal('Leo', '/board')).json()).kids.map((k: { name: string }) => k.name)).toEqual(['Leo']);
    expect((await h.portal('Leo', '/tick', { kid_id: 'kid-maya', task_id: 'job-dogs' })).status).toBe(404);
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    expect((await h.portal('Maya', '/tick', { kid_id: 'kid-maya', task_id: 'job-dogs' })).status).toBe(200);
    expect((await h.portal('Alex', '/tick', { kid_id: 'kid-maya', task_id: 'job-dogs' })).status).toBe(200);
    expect(h.audits().map((a) => a.action)).toEqual(['homeschool.task.tick', 'homeschool.task.tick']);
  });
});
