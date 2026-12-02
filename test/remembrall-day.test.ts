// ISC-115 (P9; behaviour row AB-41): the deck's day turns over at the family day's
// midnight (Alex's departure from Anki's 4 AM, 13:45).
import { afterEach, expect, test } from 'bun:test';
import { instantOf, shiftDay } from '../server/modules/calendar/time.ts';
import { deckCounts } from '../server/modules/scriptorium/study/queue.ts';
import { nextDayAt, todayOf } from '../server/modules/scriptorium/study/sched.ts';
import { userId } from '../server/seed.ts';
import { studyDeck } from './fixtures/remembrall-answers.ts';
import { ZONE } from './fixtures/remembrall-study.ts';
import { taskHouse } from './fixtures/remembrall-task.ts';
import { cleanupTasks } from './fixtures/tasks.ts';

afterEach(cleanupTasks);

const MAYA = userId('Maya');

test("the deck day turns over at the family day's midnight", () => {
  const h = taskHouse();
  // One new card a day: today she learns the first; the second waits for tomorrow.
  const { deckId } = h.deck('Family Verses', ['Maya'], 2, 1);
  const today = todayOf(h.now());
  studyDeck(h.db, MAYA, deckId, h.now(), () => 4);

  const midnight = instantOf(shiftDay(today, 1), '00:00:00', ZONE);
  expect(nextDayAt(h.now())).toBe(midnight);
  const read = (now: number) => {
    const clock = { now, zone: ZONE };
    return { deckDay: todayOf(clock), counts: deckCounts(h.db, MAYA, deckId, clock) };
  };

  // The last instant of today: the deck reads today and is finished.
  expect(read(midnight - 1)).toEqual({ deckDay: today, counts: { new: 0, learn: 0, due: 0 } });
  // The first instant of tomorrow: the deck reads tomorrow and the new card is in.
  const tomorrow = shiftDay(today, 1);
  expect(read(midnight)).toEqual({ deckDay: tomorrow, counts: { new: 1, learn: 0, due: 0 } });
  // Not at 4 AM, as Anki would: an hour before midnight is still today.
  expect(read(midnight - 3_600_000)).toEqual({ deckDay: today, counts: { new: 0, learn: 0, due: 0 } });
});
