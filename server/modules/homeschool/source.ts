import type { DB } from '../../db.ts';
import { isDemoMode } from '../../demo/index.ts';
import { namePeople } from '../../lib/guests.ts';
import { dayOf } from '../calendar/time.ts';

/**
 * Where the kids' points and today's jobs come from: the family's own
 * HomeSchool app (its /api/integration endpoints, a service key in
 * BURROW_HOMESCHOOL_KEY). Nothing here is stored in SQLite: the last answer is
 * held in memory, refreshed by the module's timer and after every tick, so the
 * wall's synchronous panel read never waits on the network. Unset, demo mode
 * serves a family computed from the people in the house, in memory only.
 */

export type SchoolTaskStatus = 'Todo' | 'Pending' | 'Approved' | 'Rejected';
export type SchoolTask = { id: string; title: string; points: number; status: SchoolTaskStatus };
export type SchoolPoints = { balance: number; total_earned: number; level: number; streak: number };
export type SchoolKid = {
  /** HomeSchool's child id. */
  id: string;
  name: string;
  username: string | null;
  /** The Burrow person with the same username (or name), for their face; null when nobody matches. */
  user_id: string | null;
  points: SchoolPoints;
  tasks: SchoolTask[];
};
export type SchoolBoard = { state: 'ok' | 'offline' | 'not_set_up'; date: string; kids: SchoolKid[] };

type RemoteKid = Omit<SchoolKid, 'user_id'>;

const url = () => process.env.BURROW_HOMESCHOOL_URL?.trim().replace(/\/+$/, '') ?? '';
const key = () => process.env.BURROW_HOMESCHOOL_KEY?.trim() ?? '';
export const homeSchoolConfigured = () => url() !== '' && key() !== '';
const isDemo = () => !homeSchoolConfigured() && isDemoMode();

let last: { date: string; kids: RemoteKid[] } | null = null;

const today = (at = Date.now()) => dayOf(at);

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return await fetch(`${url()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key()}`, 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(8000),
  });
}

type WireKid = {
  childId: string; username: string | null; displayName: string;
  points: { balance: number; totalEarned: number; level: number; streak: number };
  tasks: { id: string; title: string; points: number; status: SchoolTaskStatus }[];
};

/** Reads today's family from HomeSchool into memory. A failure leaves nothing, so the wall says HomeSchool isn't answering. */
export async function refreshHomeSchool(at = Date.now()): Promise<void> {
  if (!homeSchoolConfigured()) return;
  const date = today(at);
  try {
    const res = await call(`/api/integration/family?date=${date}`);
    if (!res.ok) throw new Error(`HomeSchool answered ${res.status}`);
    const body = await res.json() as { children: WireKid[] };
    last = {
      date,
      kids: body.children.map((k) => ({
        id: k.childId,
        name: k.displayName,
        username: k.username,
        points: { balance: k.points.balance, total_earned: k.points.totalEarned, level: k.points.level, streak: k.points.streak },
        tasks: k.tasks.map((t) => ({ id: t.id, title: t.title, points: t.points, status: t.status })),
      })),
    };
  } catch (error) {
    last = null;
    console.warn(`homeschool: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ---- the demo family, in memory ----

const DEMO_TASKS: readonly [string, number][] = [
  ['Make your bed', 5], ['Feed the dogs', 10], ['Read for 20 minutes', 15], ['Unpack the dishwasher', 10], ['Maths worksheet', 20],
];
const demoTicks = new Map<string, SchoolTaskStatus>();

function demoKids(db: DB): RemoteKid[] {
  // guests: filtered by helper: members only by the SQL role clause, and every name handed out goes through namePeople for the bare wall
  const people = namePeople(db, db
    .query<{ id: string; name: string; username: string }, []>(
      "SELECT id, name, username FROM users WHERE role = 'member' AND disabled_at IS NULL ORDER BY sort, name",
    )
    .all(), '');
  return people.map((p, n) => {
    const tasks = DEMO_TASKS.filter((_, i) => (i + n) % 5 !== 4).map(([title, points], i): SchoolTask => {
      const id = `demo-${p.id}-${i}`;
      const seeded: SchoolTaskStatus = i < n ? 'Approved' : i === n ? 'Pending' : 'Todo';
      return { id, title, points, status: demoTicks.get(id) ?? seeded };
    });
    const balance = 35 + n * 180 + tasks.filter((t) => t.status === 'Approved').reduce((sum, t) => sum + t.points, 0);
    return {
      id: `demo-${p.id}`, name: p.name, username: p.username,
      points: { balance, total_earned: balance, level: 1 + n, streak: 2 * n },
      tasks,
    };
  });
}

// ---- reading and ticking ----

function matchPeople(db: DB, kids: RemoteKid[]): SchoolKid[] {
  // guests: returns no other person's name: never a guest by the SQL role clause, names only match a kid; only the id leaves
  const people = db
    .query<{ id: string; name: string; username: string }, []>("SELECT id, name, username FROM users WHERE role <> 'guest' AND disabled_at IS NULL")
    .all();
  const lower = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
  return kids.map((kid) => {
    const person = people.find((p) => kid.username && lower(p.username) === lower(kid.username))
      ?? people.find((p) => lower(p.name) === lower(kid.name));
    return { ...kid, user_id: person?.id ?? null };
  });
}

/** Today's board, from memory; never waits on HomeSchool. */
export function homeSchoolBoard(db: DB, at = Date.now()): SchoolBoard {
  const date = today(at);
  if (isDemo()) return { state: 'ok', date, kids: matchPeople(db, demoKids(db)) };
  if (!homeSchoolConfigured()) return { state: 'not_set_up', date, kids: [] };
  if (!last || last.date !== date) return { state: 'offline', date, kids: [] };
  return { state: 'ok', date, kids: matchPeople(db, last.kids) };
}

export type TickAnswer = 'sent' | 'already' | 'not_found' | 'failed';

/** Ticks one of today's jobs off for a kid: a Pending completion in HomeSchool, for a parent to approve there. */
export async function tickHomeSchool(db: DB, kidId: string, taskId: string, at = Date.now()): Promise<TickAnswer> {
  const board = homeSchoolBoard(db, at);
  const task = board.kids.find((k) => k.id === kidId)?.tasks.find((t) => t.id === taskId);
  if (!task) return 'not_found';
  if (task.status === 'Pending' || task.status === 'Approved') return 'already';
  if (isDemo()) {
    demoTicks.set(taskId, 'Pending');
    return 'sent';
  }
  try {
    const res = await call(`/api/integration/children/${encodeURIComponent(kidId)}/completions`, {
      method: 'POST', body: JSON.stringify({ choreTaskId: taskId, taskDate: board.date }),
    });
    if (res.status === 409) return 'already';
    if (res.status === 404) return 'not_found';
    return res.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  } finally {
    await refreshHomeSchool(at);
  }
}

/** For tests: forget the last answer and the demo's ticks. */
export function resetHomeSchool(): void {
  last = null;
  demoTicks.clear();
}
