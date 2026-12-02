import type { CSSProperties } from 'react';
import type { CalendarCountdown, HomeSchoolBoard, HomeSchoolKid } from '../../api.ts';
import type { WallPlaceId } from './places.ts';
import { PersonMark } from '../people/PersonMark.tsx';
import { CountdownLine } from '../countdowns/CountdownLine.tsx';
import '../school/wall-school.css';

/** A kid's day in numbers: a job counts once it is ticked, waiting for a parent or approved. */
export function kidDay(kid: HomeSchoolKid) {
  const total = kid.tasks.length;
  const done = kid.tasks.filter((t) => t.status === 'Pending' || t.status === 'Approved').length;
  const finished = total > 0 && done === total;
  return { total, done, finished, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
}

export const points = (n: number) => n.toLocaleString('en-US');
export const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?';

function count(kid: HomeSchoolKid) {
  const day = kidDay(kid);
  return day.total === 0 ? 'Free day' : day.finished ? 'All done!' : `${day.done} of ${day.total}`;
}

/** One ring per kid, as the front page's chore report draws them; the face is the matching Burrow person's when there is one. */
export function schoolRings(board: HomeSchoolBoard | null | undefined) {
  if (board?.state !== 'ok') return [];
  return board.kids.map((kid) => {
    const day = kidDay(kid);
    return { id: kid.user_id ?? kid.id, name: kid.name, initial: initialOf(kid.name), pct: day.pct, finished: day.finished, words: count(kid) };
  });
}

/** The card's words when there is no board to draw: HomeSchool silent, or not set up. */
function Quiet({ board }: { board: HomeSchoolBoard | null | undefined }) {
  if (board?.state === 'not_set_up') {
    return <p className="wall-tasks-none">HomeSchool isn't set up yet<small>Add its address and key in the Burrow app's Home Assistant configuration.</small></p>;
  }
  if (board?.state === 'offline') {
    return <p className="wall-tasks-none">HomeSchool isn't answering<small>Points and tasks come back by themselves once it does.</small></p>;
  }
  if (!board) return <p className="wall-tasks-none">HomeSchool is not on the wall today</p>;
  return <p className="wall-tasks-none">No kids in HomeSchool yet</p>;
}

/**
 * TASKS on the home board, from HomeSchool: one ring per kid filled to how much
 * of today they have ticked, their points under their name, and the nearest
 * countdown at the foot. A ring opens FAMILY on that kid's list. No hooks, so
 * it renders the same on the server and in a test.
 */
export function SchoolCard({ board, onKid, countdowns, now, places = [] }: {
  board: HomeSchoolBoard | null | undefined;
  onKid: (id: string) => void;
  countdowns?: CalendarCountdown[];
  now?: Date;
  places?: readonly WallPlaceId[];
}) {
  const kids = board?.state === 'ok' ? board.kids : [];
  const rows = Math.max(1, Math.ceil(kids.length / 3));
  const all = kids.reduce((sum, kid) => sum + kidDay(kid).total, 0);
  const done = kids.reduce((sum, kid) => sum + kidDay(kid).done, 0);
  const said = kids.length === 0 ? null : all === 0 ? 'nothing today' : `${done} of ${all} done`;
  return (
    <section className="wall-card wall-tasks wall-school" data-wall-card="tasks" data-rows={rows} aria-label="Tasks">
      <h2 className="wall-label">Tasks {said ? <em>{said}</em> : null}</h2>
      {kids.length === 0 ? <Quiet board={board} /> : (
        <div className="wall-girls">
          {kids.map((kid) => {
            const day = kidDay(kid);
            return (
              <button
                key={kid.id}
                type="button"
                className="wall-girl"
                data-wall-ring={kid.id}
                data-done={day.finished ? 'true' : 'false'}
                aria-label={`${kid.name}: ${count(kid)}, ${points(kid.points.balance)} points. Open their list`}
                onClick={() => onKid(kid.id)}
              >
                <span className="wall-ring" style={{ '--p': day.finished ? 100 : day.pct } as CSSProperties}>
                  <PersonMark shape="ring" id={kid.user_id ?? kid.id} initial={initialOf(kid.name)} />
                </span>
                <b>{kid.name}</b>
                <span className="wall-girl-count">{count(kid)}</span>
                <span className="wall-pts">{points(kid.points.balance)}</span>
              </button>
            );
          })}
        </div>
      )}
      {places.includes('countdown')
        ? <div className="wall-place" data-place="countdown"><CountdownLine countdowns={countdowns} now={now ?? new Date()} /></div>
        : <p className="wall-tasks-foot">{kids.length > 0 && all === 0 ? 'No tasks today' : 'Tap your name to tick your tasks'}</p>}
    </section>
  );
}
