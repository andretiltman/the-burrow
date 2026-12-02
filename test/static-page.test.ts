/** A wall screen must never keep an old page whose files are gone after an update (server/app.ts staticFile). */
import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { staticFile } from '../server/app.ts';

const root = mkdtempSync(join(tmpdir(), 'burrow-static-'));
mkdirSync(join(root, 'assets'));
writeFileSync(join(root, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
writeFileSync(join(root, 'assets', 'index-NEW.css'), 'body{}');
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('the page is never stored, so the next load after an update is the new one', () => {
  expect(staticFile('/panel', root).headers.get('cache-control')).toBe('no-store');
});

test('a file from an older build is a 404, never the page standing in for a stylesheet', async () => {
  const old = staticFile('/assets/index-OLD.css', root);
  expect(old.status).toBe(404);
  const current = staticFile('/assets/index-NEW.css', root);
  expect(current.status).toBe(200);
  expect(current.headers.get('cache-control')).toContain('immutable');
});
