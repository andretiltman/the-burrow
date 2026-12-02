import { useEffect, useState } from 'react';
import { api, type HomeSchoolBoard, type HomeSchoolKid, type HomeSchoolTask } from '../api.ts';
import { Masthead } from '../ui.tsx';
import './homeschool.css';

const points = (n: number) => n.toLocaleString('en-US');
const STATUS: Record<HomeSchoolTask['status'], string> = { Todo: '', Pending: 'waiting for a parent', Approved: 'done', Rejected: 'try again' };
const MARK: Record<HomeSchoolTask['status'], string> = { Todo: '', Pending: '⧗', Approved: '✓', Rejected: '↺' };

function summary(kid: HomeSchoolKid) {
  const done = kid.tasks.filter((t) => t.status === 'Pending' || t.status === 'Approved').length;
  return kid.tasks.length === 0 ? 'nothing today' : `${done} of ${kid.tasks.length} done`;
}

/** The home screen's card: each kid this person may see, their points and how today is going. */
export function HomeSchoolCard({ board, go }: { board: HomeSchoolBoard; go: (href: string) => void }) {
  return (
    <section className="hs-home">
      <header><h2>★ HomeSchool</h2></header>
      {board.kids.map((kid) => (
        <div className="hs-home-kid" key={kid.id}>
          <b>{kid.name}</b>
          <span className="hs-pts">★ {points(kid.points.balance)}</span>
          <small>{summary(kid)}</small>
        </div>
      ))}
      <footer><button type="button" onClick={() => go('/homeschool')}>Today's tasks ›</button></footer>
    </section>
  );
}

function words(board: HomeSchoolBoard | null, failed: boolean) {
  if (failed) return "Couldn't reach The Burrow just now.";
  if (!board) return 'Reading HomeSchool…';
  if (board.state === 'not_set_up') return "HomeSchool isn't set up yet.";
  if (board.state === 'offline') return "HomeSchool isn't answering right now.";
  return board.kids.length === 0 ? 'No kids in HomeSchool are linked to you.' : '';
}

/**
 * /homeschool: each kid's points and today's tasks, read from the family's
 * HomeSchool app. A kid ticks their own; a parent can tick for any kid. A tick
 * waits in HomeSchool for a parent's approval, where points are given.
 */
export function HomeSchool() {
  const [board, setBoard] = useState<HomeSchoolBoard | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let current = true;
    api.homeschoolBoard().then((b) => { if (current) setBoard(b); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, []);

  const tick = async (kid: string, task: string) => {
    setBusy(task);
    setProblem('');
    try {
      setBoard((await api.homeschoolTick(kid, task)).board);
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "HomeSchool isn't answering. Try again.");
    } finally {
      setBusy('');
    }
  };

  const said = words(board, failed);
  return (
    <div className="hs-page">
      <Masthead title="HomeSchool" sub="Points and today's tasks" />
      {said ? <p className="hs-empty">{said}</p> : null}
      {problem ? <p className="hs-empty" role="status">{problem}</p> : null}
      {board?.state === 'ok' ? board.kids.map((kid) => (
        <section className="hs-kid" key={kid.id}>
          <header>
            <h2>{kid.name}</h2>
            <span className="hs-pts">★ {points(kid.points.balance)}</span>
          </header>
          <p className="hs-meta">Level {kid.points.level}{kid.points.streak > 1 ? ` · ${kid.points.streak}-day streak` : ''} · {summary(kid)}</p>
          {kid.tasks.length === 0 ? <p className="hs-meta">Nothing on the list today.</p> : (
            <ul>
              {kid.tasks.map((task) => {
                const open = task.status === 'Todo' || task.status === 'Rejected';
                return (
                  <li key={task.id} data-s={task.status.toLowerCase()}>
                    <span className="hs-box" aria-hidden="true">{MARK[task.status]}</span>
                    <span className="hs-title">{task.title}{STATUS[task.status] ? <small>{STATUS[task.status]}</small> : null}</span>
                    <span className="hs-task-pts">+{task.points}</span>
                    {open ? (
                      <button type="button" disabled={busy !== ''} onClick={() => { void tick(kid.id, task.id); }}>
                        {busy === task.id ? 'Sending…' : 'Done'}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )) : null}
    </div>
  );
}
