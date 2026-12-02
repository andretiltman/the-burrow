/**
 * FAMILY on the kitchen wall (run ISA burrow-wall-command-center, ISC-3 behind
 * the doors): its Tasks page is every kid's HomeSchool jobs (wall/school),
 * then a second page. Words through the real components; the fit is measured
 * in real Chrome.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { HomeSchoolBoard } from '../client/src/api.ts';
import type { WallPanel } from '../client/src/wall/contract.ts';
import { WallViewHost } from '../client/src/wall/views/WallViewHost.tsx';

const CSS = readFileSync(join(import.meta.dir, '../client/src/wall/wall-views.css'), 'utf8');
const SCHOOL_CSS = readFileSync(join(import.meta.dir, '../client/src/wall/school/wall-school.css'), 'utf8');

const family = (homeschool: HomeSchoolBoard | undefined) => {
  const panel = { today: '2026-11-22T15:00:00.000Z', season: { name: 'base' }, blocks: homeschool ? { homeschool } : {} } as unknown as WallPanel;
  return renderToStaticMarkup(createElement(WallViewHost, { view: 'family', panel, reload: async () => {}, onHome: () => {}, focusPerson: null })).replaceAll('&#x27;', "'");
};

describe('empty', () => {
  test('empty: FAMILY\'s Tasks page with no HomeSchool block, not set up, offline or no kids says so in words', () => {
    expect(family(undefined)).toContain("HomeSchool isn't answering.");
    expect(family({ state: 'offline', date: '2026-11-22', kids: [] })).toContain("HomeSchool isn't answering.");
    expect(family({ state: 'not_set_up', date: '2026-11-22', kids: [] })).toContain("HomeSchool isn't set up yet.");
    expect(family({ state: 'ok', date: '2026-11-22', kids: [] })).toContain('No kids in HomeSchool yet.');
  });

  test('empty: a kid with no jobs today says so in her column, and a board with kids draws no empty line', () => {
    const html = family({ state: 'ok', date: '2026-11-22', kids: [{ id: 'k1', name: 'Alma', username: 'alma', user_id: null, points: { balance: 0, total_earned: 0, level: 1, streak: 0 }, tasks: [] }] });
    expect(html).toContain('Alma');
    expect(html).toContain("Nothing on Alma's list today.");
    expect(html).not.toContain('No kids in HomeSchool yet.');
  });
});

describe('small print', () => {
  /** The size the wall sets for one selector inside a rule's selector list. */
  function size(selector: string): number {
    const at = CSS.indexOf(selector);
    expect(at, selector).toBeGreaterThan(-1);
    return Number(/font-size: (\d+)px/.exec(CSS.slice(at, CSS.indexOf('}', at)))?.[1]);
  }

  test('small print: the paused reading plan\'s line, the Telly\'s heading and a screen\'s minutes left are over 20 px at a pane\'s 0.85 zoom', () => {
    for (const selector of [
      '.wall-view .wall-pane .bread-panel .bread-panel-paused',
      '.wall-view .wall-pane .telly-panel h2',
      '.wall-view .wall-pane .telly-panel .telly-warning',
    ]) expect(size(selector) * 0.85, selector).toBeGreaterThanOrEqual(20);
  });
});

describe('ISC-4 behind FAMILY: every control on the Tasks page is a finger\'s size', () => {
  const decl = (selector: string) => {
    const at = SCHOOL_CSS.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return SCHOOL_CSS.slice(SCHOOL_CSS.indexOf('{', at) + 1, SCHOOL_CSS.indexOf('}', at));
  };
  test('controls: a job\'s row and the two buttons that confirm it are at least 64 px tall, and no text is under 20 px', () => {
    const heights = [...SCHOOL_CSS.matchAll(/min-height:\s*(\d+)px/g)].map(([, px]) => Number(px)).filter((px) => px > 0);
    expect(heights.length).toBeGreaterThan(1);
    expect(heights.filter((px) => px < 64)).toEqual([]);
    expect(decl('.wall-school-row[data-s="ask"] .wall-school-row-head')).toContain('min-height: 64px;');
    const sizes = [...SCHOOL_CSS.matchAll(/font-size:\s*(\d+)px/g)].map(([, px]) => Number(px));
    expect(sizes.filter((px) => px < 20)).toEqual([]);
  });
});
