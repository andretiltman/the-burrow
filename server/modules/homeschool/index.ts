import type { BurrowModule, Ctx, PanelApiCtx, ViewCtx } from '../../module.ts';
import { audit } from '../../audit.ts';
import { getUser } from '../../actor.ts';
import type { DB } from '../../db.ts';
import { badRequest, HttpError, json, notFound } from '../../lib/http.ts';
import { wallNetsOnly } from '../calendar/write/fence.ts';
import { homeSchoolBoard, homeSchoolConfigured, refreshHomeSchool, tickHomeSchool, type SchoolBoard, type TickAnswer } from './source.ts';

export type { SchoolBoard, SchoolKid, SchoolTask, SchoolTaskStatus } from './source.ts';

const REFRESH_MS = 30_000;

/** One person's view: a parent sees every kid, anyone else only themselves. */
function boardFor(db: DB, userId: string): SchoolBoard {
  const board = homeSchoolBoard(db);
  if (getUser(db, userId)?.role === 'admin') return board;
  return { ...board, kids: board.kids.filter((kid) => kid.user_id === userId) };
}

function tickBody(raw: unknown): { kid_id: string; task_id: string } {
  const body = (raw ?? {}) as Record<string, unknown>;
  if (typeof body.kid_id !== 'string' || typeof body.task_id !== 'string' || !body.kid_id || !body.task_id) {
    throw badRequest('send kid_id and task_id');
  }
  return { kid_id: body.kid_id, task_id: body.task_id };
}

function tickReply(answer: TickAnswer, board: SchoolBoard): Response {
  if (answer === 'not_found') throw notFound('no such task today');
  if (answer === 'failed') throw new HttpError(502, "HomeSchool isn't answering", 'upstream');
  return json({ state: answer, board });
}

async function portalTick(ctx: Ctx): Promise<Response> {
  const { kid_id, task_id } = tickBody(await ctx.body());
  if (ctx.actor.kind !== 'user') throw notFound('no such task today');
  const mine = boardFor(ctx.db, ctx.actor.user.id).kids.some((kid) => kid.id === kid_id);
  if (!mine) throw notFound('no such task today');
  const answer = await tickHomeSchool(ctx.db, kid_id, task_id);
  audit(ctx.db, ctx.actor, 'homeschool.task.tick', task_id, { kid: kid_id, outcome: answer });
  return tickReply(answer, boardFor(ctx.db, ctx.actor.user.id));
}

/** The wall's one write: a kid taps a job and confirms. No PIN; only the wall's own networks reach it. */
async function panelApi(ctx: PanelApiCtx): Promise<Response | null> {
  if (ctx.method !== 'POST' || ctx.subPath !== '/tick') return null;
  if (!wallNetsOnly(ctx.ip)) throw notFound('no such panel route');
  const { kid_id, task_id } = tickBody(await ctx.body());
  const answer = await tickHomeSchool(ctx.db, kid_id, task_id);
  audit(ctx.db, { kind: 'anon', scopes: [] }, 'homeschool.wall.tick', task_id, { kid: kid_id, outcome: answer });
  return tickReply(answer, homeSchoolBoard(ctx.db));
}

export const homeschool: BurrowModule = {
  id: 'homeschool',
  title: 'HomeSchool',
  nav: { label: 'HomeSchool', glyph: '⭐', href: '/homeschool', order: 72 },
  migrations: [],
  routes: [
    { method: 'GET', path: '/board', scope: 'homeschool:read', handler: (ctx) => boardFor(ctx.db, ctx.actor.kind === 'user' ? ctx.actor.user.id : '') },
    { method: 'POST', path: '/tick', scope: 'homeschool:write', handler: portalTick },
  ],
  widget: (ctx: ViewCtx) => boardFor(ctx.db, ctx.userId),
  panel: (ctx: ViewCtx) => homeSchoolBoard(ctx.db, ctx.today.getTime()),
  panelApi,
  start: () => {
    if (!homeSchoolConfigured()) return;
    void refreshHomeSchool();
    setInterval(() => { void refreshHomeSchool(); }, REFRESH_MS);
  },
  exportContent: () => [],
};
