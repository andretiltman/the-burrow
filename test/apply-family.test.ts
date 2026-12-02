/** The HA app's `family` option applied to a house that already exists (server/seed.ts applyFamily). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.ts';
import { rid } from '../server/lib/ids.ts';
import { applyFamily, seedUsers, type SeedUser } from '../server/seed.ts';

const dir = mkdtempSync(join(tmpdir(), 'burrow-apply-family-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const member = (name: string, username: string, role: SeedUser['role'], sort: number): SeedUser =>
  ({ name, username, role, auth: 'password', glyph: '🙂', birthday: null, blurb: '', sort, deck: true });

test('the listed family replaces the sample one: added, kept, and the rest switched off but never deleted', () => {
  const app = createApp(join(dir, `${rid('fam')}.sqlite`));
  seedUsers(app.db);
  app.db.query("INSERT INTO users (id, slug, username, name, role, auth_kind, glyph, sort, created_at) VALUES ('user_pat', 'pat', 'pat', 'Pat', 'guest', 'password', '🦉', 99, '2026-12-02')").run();
  const before = app.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM users').get()!.n;

  const family = [member('Andre', 'andre', 'admin', 10), member('Amy', 'amy', 'admin', 20), member('Kate', 'kate', 'member', 30), member('Maya', 'maya', 'member', 40)];
  const result = applyFamily(app.db, family);
  expect(result.added).toEqual(['Andre', 'Amy', 'Kate']);
  expect(result.disabled.sort()).toEqual(['Alex', 'Eli', 'Leo', 'Nora', 'Sam']);

  const live = app.db.query<{ name: string; role: string }, []>('SELECT name, role FROM users WHERE disabled_at IS NULL ORDER BY sort').all();
  expect(live).toEqual([
    { name: 'Andre', role: 'admin' }, { name: 'Amy', role: 'admin' }, { name: 'Kate', role: 'member' }, { name: 'Maya', role: 'member' }, { name: 'Pat', role: 'guest' },
  ]);
  expect(app.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM users').get()!.n).toBe(before + 3);

  // Applying it again changes nothing.
  expect(applyFamily(app.db, family)).toEqual({ added: [], disabled: [] });
});
