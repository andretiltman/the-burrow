/**
 * FAMILY (ISC-21, ISC-29, ISC-32): every kid's HomeSchool tasks, ticked with
 * a tap and a "Yes, it's done!" (no PIN), then a second page with the
 * Remembrall counts, typing and the Telly. Two pages, so neither scrolls (ISC-2).
 */
import { useEffect, useState } from 'react';
import { api, formatStudiedToday, type PanelProgress } from '../../api.ts';
import { PersonMark } from '../people/PersonMark.tsx';
import { TellyPanelSection } from '../../screens/Panel.tsx';
import { WallSchool } from '../school/WallSchool.tsx';
import type { WallPanel } from '../contract.ts';
import { WallFit } from './WallFit.tsx';
import { WallViewBar, type WallPage } from './WallViewBar.tsx';

export const FAMILY_PAGES: readonly WallPage[] = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'more', label: 'Verses · typing · TV' },
];

function due(p: PanelProgress) {
  if ('mode' in p) {
    return <div className="meta">{p.due === null ? ('state' in p.status && p.status.state === 'switching' ? 'moving to Anki' : 'Anki not connected') : `${p.due} due in Anki`}</div>;
  }
  return p.due === 0 ? <div className="pill done">✓ done</div> : <div className="num">{p.due} <small>due</small></div>;
}

/** The Remembrall counts the old wall carried: due now, studied today, known by heart, one row per person. */
export function WallRemembrall({ people }: { people: readonly PanelProgress[] }) {
  if (people.length === 0) return <p className="wall-pane-empty">Nobody has verses on the wall yet.</p>;
  return (
    <section className="wall-remembrall" aria-label="The Remembrall">
      <p className="label">The Remembrall</p>
      <div className="wall-remembrall-head" aria-hidden="true"><span /><span>due</span><span>studied today</span><span>by heart</span></div>
      {people.map((p) => (
        <div className="wall-remembrall-row" key={p.id}>
          <div className="wall-remembrall-who"><PersonMark shape="avatar" id={p.id} glyph={p.glyph} /><span className="name">{p.name}</span></div>
          {due(p)}
          <div className="meta">{'mode' in p ? 'See Anki' : formatStudiedToday(p.studied_today)}</div>
          <div className="meta">{'mode' in p ? 'See Anki' : p.mastered}</div>
        </div>
      ))}
    </section>
  );
}

export function WallFamily({
  panel,
  reload,
  onHome,
  focusPerson,
}: {
  panel: WallPanel;
  /** When the read that brought `panel` was asked; unused since the tasks page draws straight from `panel`. */
  panelAsked?: number;
  reload: () => Promise<void>;
  onHome: () => void;
  focusPerson: string | null;
}) {
  const blocks = panel.blocks;
  const [page, setPage] = useState('tasks');
  // A ring tap on the home board lands on that kid's list, which lives on the tasks page.
  useEffect(() => { if (focusPerson) setPage('tasks'); }, [focusPerson]);
  const tick = async (kid: string, task: string) => {
    await api.panelHomeschoolTick(kid, task);
    await reload();
  };
  return (
    <div className="wall-family">
      <WallViewBar door="family" onHome={onHome} pages={FAMILY_PAGES} page={page} onPage={setPage} />
      <div className="wall-view-body wall-family-tasks" hidden={page !== 'tasks'}>
        <WallSchool board={blocks.homeschool} focusKid={focusPerson} onTick={tick} />
      </div>
      <div className="wall-view-body wall-family-more" hidden={page !== 'more'}>
        <WallFit className="wall-family-verses" label="The Remembrall">
          <WallRemembrall people={blocks.scriptorium?.people ?? []} />
        </WallFit>
        <div className="wall-family-side">
          <WallFit className="wall-family-typing" label="Typing">
            <p className="wall-pane-empty">No typing runs this week.</p>
          </WallFit>
          <WallFit className="wall-family-telly" label="The Telly">
            {blocks.telly ? <TellyPanelSection block={blocks.telly} /> : <p className="wall-pane-empty">The Telly is not on the wall.</p>}
          </WallFit>
        </div>
      </div>
    </div>
  );
}
