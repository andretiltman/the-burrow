import { useEffect, useState, type CSSProperties } from 'react';
import type { HomeSchoolBoard, HomeSchoolKid, HomeSchoolTask } from '../../api.ts';
import { PersonMark } from '../people/PersonMark.tsx';
import { initialOf, kidDay, points } from '../home/SchoolCard.tsx';
import './wall-school.css';

/** Rows a column shows before "+N more" (the approved mockup: eight 84 px rows under the kid's head). */
export const SCHOOL_ROWS = 8;

type Asking = { kid: string; task: string };

const MARK: Record<HomeSchoolTask['status'], string> = { Todo: '', Pending: '⧗', Approved: '✓', Rejected: '↺' };
const UNDER: Partial<Record<HomeSchoolTask['status'], string>> = { Pending: 'Waiting for Mom or Dad', Rejected: 'Try again' };

function TaskRow({ task, asking, busy, onAsk, onYes, onNo }: {
  task: HomeSchoolTask;
  asking: boolean;
  busy: boolean;
  onAsk: () => void;
  onYes: () => void;
  onNo: () => void;
}) {
  const open = task.status === 'Todo' || task.status === 'Rejected';
  const state = asking ? 'ask' : task.status.toLowerCase();
  const head = (
    <>
      <span className="wall-school-box" aria-hidden="true">{asking ? '' : MARK[task.status]}</span>
      <span className="wall-school-title"><span>{task.title}</span>{!asking && UNDER[task.status] ? <small>{UNDER[task.status]}</small> : null}</span>
      <span className="wall-school-pts">+{task.points}</span>
    </>
  );
  if (asking) {
    return (
      <li className="wall-school-row" data-s={state}>
        <div className="wall-school-row-head">{head}</div>
        <div className="wall-school-ask">
          <button type="button" className="is-yes" disabled={busy} onClick={onYes}>{busy ? 'Sending…' : "Yes, it's done!"}</button>
          <button type="button" className="is-no" disabled={busy} onClick={onNo}>Not yet</button>
        </div>
      </li>
    );
  }
  return (
    <li className="wall-school-row" data-s={state}>
      <button type="button" className="wall-school-row-head" disabled={!open} onClick={onAsk}
        aria-label={`${task.title}, ${task.points} points${open ? '. Tick it off' : `, ${task.status === 'Pending' ? 'waiting for a parent' : 'done'}`}`}>
        {head}
      </button>
    </li>
  );
}

function KidColumn({ kid, asking, busy, problem, onAsk, onYes, onNo }: {
  kid: HomeSchoolKid;
  asking: string | null;
  busy: boolean;
  problem: string;
  onAsk: (task: string) => void;
  onYes: () => void;
  onNo: () => void;
}) {
  const day = kidDay(kid);
  const room = asking ? SCHOOL_ROWS - 1 : SCHOOL_ROWS;
  const shown = kid.tasks.slice(0, room);
  const more = kid.tasks.length - shown.length;
  const about = [`Level ${kid.points.level}`, kid.points.streak > 1 ? `${kid.points.streak}-day streak` : null].filter(Boolean).join(' · ');
  return (
    <section className="wall-school-col" data-kid={kid.id} aria-label={kid.name}>
      <header className="wall-school-who">
        <span className="wall-ring" data-done={day.finished ? 'true' : 'false'} style={{ '--p': day.finished ? 100 : day.pct } as CSSProperties}>
          <PersonMark shape="ring" id={kid.user_id ?? kid.id} initial={initialOf(kid.name)} />
        </span>
        <div><h2>{kid.name}</h2><p>{about}</p></div>
        <span className="wall-pts">{points(kid.points.balance)}</span>
      </header>
      {kid.tasks.length === 0 ? <p className="wall-school-none">Nothing on {kid.name}'s list today.</p> : (
        <ul className="wall-school-rows">
          {shown.map((task) => (
            <TaskRow key={task.id} task={task} asking={asking === task.id} busy={busy}
              onAsk={() => onAsk(task.id)} onYes={onYes} onNo={onNo} />
          ))}
        </ul>
      )}
      {problem ? <p className="wall-school-more is-problem" role="status">{problem}</p>
        : more > 0 ? <p className="wall-school-more">+{more} more in HomeSchool</p>
          : day.finished ? <p className="wall-school-more">All done for today!</p> : null}
    </section>
  );
}

/**
 * FAMILY → Tasks: every kid's jobs for today from HomeSchool, one column each.
 * A tap asks "Yes, it's done! / Not yet" before anything is sent, because a
 * tick lands in HomeSchool as waiting for a parent and the wall can't take it
 * back. No PIN: the wall's own networks are the fence (server/modules/homeschool).
 */
export function WallSchool({ board, focusKid, onTick }: {
  board: HomeSchoolBoard | undefined;
  focusKid: string | null;
  /** Sends the tick; resolves once the wall has read the board again, rejects with the words to show. */
  onTick: (kid: string, task: string) => Promise<void>;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ kid: string; words: string } | null>(null);
  useEffect(() => { setAsking(null); setProblem(null); }, [focusKid]);

  if (!board || board.state !== 'ok') {
    const words = board?.state === 'not_set_up' ? "HomeSchool isn't set up yet." : "HomeSchool isn't answering. Points and tasks come back by themselves once it does.";
    return <div className="wall-school-lost"><p>{words}</p></div>;
  }
  if (board.kids.length === 0) return <div className="wall-school-lost"><p>No kids in HomeSchool yet.</p></div>;

  const yes = async () => {
    if (!asking) return;
    const { kid, task } = asking;
    setBusy(true);
    setProblem(null);
    try {
      await onTick(kid, task);
      setAsking(null);
    } catch (error) {
      setProblem({ kid, words: error instanceof Error && error.message ? error.message : "HomeSchool isn't answering. Try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wall-school-board" data-cols={Math.min(board.kids.length, 4)}>
      {board.kids.map((kid) => (
        <KidColumn key={kid.id} kid={kid}
          asking={asking?.kid === kid.id ? asking.task : null}
          busy={busy}
          problem={problem?.kid === kid.id ? problem.words : ''}
          onAsk={(task) => { setProblem(null); setAsking({ kid: kid.id, task }); }}
          onYes={() => { void yes(); }}
          onNo={() => setAsking(null)} />
      ))}
    </div>
  );
}
