import { house } from './tasks.ts';
import { switchOn } from './remembrall-answers.ts';
import { ZONE, makeDeck, makeNote } from './remembrall-study.ts';
import type { SchedClock } from '../../server/modules/scriptorium/study/sched.ts';
import { userId } from '../../server/seed.ts';

/**
 * A Remembrall house (P9): the real app with the family seeded and the wall clock pinned by
 * the house fixture in tasks.ts (Saturday 24 October 2026, 11:00 in the morning, family time), the switch on unless asked otherwise, and decks built straight into the new store. Every
 * read goes through the router as the screens' will. Close it with `cleanupTasks` after each test.
 */
export function taskHouse({ switched = true } = {}) {
  const { app, call } = house();
  const db = app.db;
  if (switched) switchOn(db);
  /** The wall clock as the study engine reads it. */
  const now = (): SchedClock => ({ now: Date.now(), zone: ZONE });
  const json = async (who: string, path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => {
    const response = await call(who, path, method, body, headers);
    return { status: response.status, body: await response.json() };
  };
  /** A deck of `cards` basic cards, studied by `members` (names), `newPerDay` new a day. */
  const deck = (name: string, members: string[], cards: number, newPerDay = 5) => {
    const deckId = makeDeck(db, { name, members: members.map((m) => userId(m)), options: { newPerDay } });
    const ids = Array.from({ length: cards }, (_, i) => makeNote(db, { deckId, kind: 'basic', place: i }).cards[0]!);
    return { deckId, cards: ids };
  };
  const finishedDays = (who: string) =>
    db.query<{ day: string; kind: string; answer_row: number | null }, [string]>(
      'SELECT day, kind, answer_row FROM scriptorium_finished_days WHERE user_id = ? ORDER BY day',
    ).all(userId(who));
  return { app, db, call, json, now, deck, finishedDays };
}
