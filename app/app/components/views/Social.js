'use client';

import { useEffect, useMemo, useState } from 'react';
import Masthead from '../Masthead';
import useReveal from '../useReveal';
import Moodboards from './Moodboards';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WEEKDAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

function monthCells(year, month) {
  /* Monday-first, padded at both ends so the grid always reads as weeks */
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < lead; i += 1) {
    const d = new Date(Date.UTC(year, month, 1 - (lead - i)));
    cells.push({ day: d.getUTCDate(), key: d.toISOString().slice(0, 10), outside: true });
  }
  for (let d = 1; d <= days; d += 1) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, key, outside: false });
  }
  while (cells.length % 7 !== 0) {
    const last = new Date(cells[cells.length - 1].key + 'T00:00:00Z');
    last.setUTCDate(last.getUTCDate() + 1);
    cells.push({ day: last.getUTCDate(), key: last.toISOString().slice(0, 10), outside: true });
  }
  return cells;
}

function SocialCalendar({ posts, open, month, setMonth, isAdam }) {
  const dated = posts.filter((p) => p.scheduled_for);
  const undated = posts.filter((p) => !p.scheduled_for);
  const year = month.getFullYear();
  const m = month.getMonth();
  const today = new Date().toISOString().slice(0, 10);
  const cells = monthCells(year, m);
  const byDay = {};
  dated.forEach((p) => {
    const k = String(p.scheduled_for).slice(0, 10);
    (byDay[k] = byDay[k] || []).push(p);
  });

  const shift = (n) => {
    const d = new Date(Date.UTC(year, m + n, 1));
    setMonth(d);
  };

  return (
    <>
      <div className="cal-toolbar" style={{ marginBottom: 10 }}>
        <div className="cal-nav">
          <button className="btn btn-sm" onClick={() => shift(-1)} aria-label="Previous month">&larr;</button>
          <span className="cal-title">{MONTHS[m]} {year}</span>
          <button className="btn btn-sm" onClick={() => shift(1)} aria-label="Next month">&rarr;</button>
        </div>
        <span className="spacer" />
        <span className="cal-count">{dated.length} scheduled</span>
      </div>

      <div className="monthview">
        <div className="mv-weekdays">
          {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
        </div>
        <div className="mv-grid">
          {cells.map((c) => (
            <div key={c.key} className={'mv-cell' + (c.outside ? ' mv-outside' : '') + (c.key === today ? ' mv-today' : '')}>
              <div className="mv-daynum">{c.day}</div>
              <div className="mv-items">
                {(byDay[c.key] || []).map((p) => (
                  <button
                    key={p.id}
                    className={'mv-post' + (p.status === 'ready' ? ' mv-post-ready' : '')}
                    onClick={() => open('social', p.id)}
                    title={p.title}
                  >
                    {p.channel ? <span className="mv-post-ch">{p.channel}</span> : null}
                    {p.title}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {undated.length ? (
        <section className="mv-unscheduled">
          <p className="eyebrow">Not scheduled yet · {undated.length}</p>
          <div className="mv-unsched-row">
            {undated.map((p) => (
              <button key={p.id} className="mv-unsched" onClick={() => open('social', p.id)}>
                <span>{p.title}</span>
                {p.theme ? <em>{p.theme}</em> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

const STAGES = [
  { key: 'dump', name: 'Brain dump', color: 'var(--faint)' },
  { key: 'developing', name: 'Developing', color: 'var(--tan)' },
  { key: 'ready', name: 'Ready', color: 'var(--standard)' },
  { key: 'shared', name: 'Shared', color: '#1a7a4a' },
];

export default function Social({ data, open, isAdam, socialBoard }) {
  const { social_ideas } = data;
  /* Moodboards live here rather than in the navigation: both answer "what are we
     making and what does it look like", and a separate tab made the social
     calendar look empty by comparison. Every hook runs before any branch. */
  const [mode, setMode] = useState(() => 'boards');
  const focusBoard = socialBoard || null;

  /* a post can send you into its board; that only makes sense on the boards
     side of the tab, so the jump also moves the view */
  useEffect(() => {
    if (focusBoard) setMode('boards');
  }, [focusBoard]);
  const [stage, setStage] = useState('all');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1));
  });
  const revealRef = useReveal([stage]);

  const shown = useMemo(
    () => (stage === 'all' ? social_ideas : social_ideas.filter((s) => s.status === stage)),
    [social_ideas, stage]
  );

  /* The switch belongs with the content, not in the masthead corner: at that
     size, beside the nav, nobody found it. */
  const modes = (
    <div className="social-switch" role="tablist" aria-label="Social views">
      <button
        role="tab"
        aria-selected={mode === 'calendar'}
        className={mode === 'calendar' ? 'on' : ''}
        onClick={() => setMode('calendar')}
      >
        Calendar
      </button>
      <button
        role="tab"
        aria-selected={mode === 'boards'}
        className={mode === 'boards' ? 'on' : ''}
        onClick={() => setMode('boards')}
      >
        Moodboards
      </button>
    </div>
  );

  if (mode === 'boards') {
    return (
      <>
        <Moodboards data={data} isAdam={isAdam} focusBoard={focusBoard} switcher={modes} />
      </>
    );
  }

  if (!isAdam) {
    const shared = social_ideas.filter((s) => s.visibility === 'shared' || s.status === 'shared' || s.status === 'ready');
    return (
      <>
        <Masthead
          eyebrow="Central Yards — Social"
          title="Content themes shared for discussion"
          lede={
            <>
              ADAM develops social thinking here and shares the ideas worth discussing.
              Anything not yet marked ready stays internal.
            </>
          }
          count={shared.length}
          countLabel="Shared ideas"
        />
        {modes}
        {shared.length === 0 ? (
          <div className="empty">
            <h3>Nothing shared yet</h3>
            <p>
              ADAM works up content themes here and shares the ones worth discussing.
              Shared ideas appear on this page.
            </p>
          </div>
        ) : (
          <SocialCalendar posts={shared} open={open} month={month} setMonth={setMonth} />
        )}
      </>
    );
  }

  const filter = (
    <>
      <button className={stage === 'all' ? 'on' : ''} onClick={() => setStage('all')}>
        Everything<em>{social_ideas.length}</em>
      </button>
      {STAGES.map((s) => (
        <button key={s.key} className={stage === s.key ? 'on' : ''} onClick={() => setStage(s.key)}>
          {s.name}<em>{social_ideas.filter((x) => x.status === s.key).length}</em>
        </button>
      ))}
    </>
  );

  return (
    <>
      <Masthead
        eyebrow="Central Yards — Social, ADAM only"
        title="Where the social thinking gets worked out"
        lede={
          <>
            A place to brain-dump, develop themes, and show how the Central Yards brand builds
            on social over time. Everything starts internal. When an idea is worth discussing,
            mark it ready and it appears on the Central Yards side.
          </>
        }
        count={social_ideas.length}
        countLabel="Ideas in the dump"
        filter={filter}
      />
      {modes}

      {shown.length === 0 ? (
        <div className="empty">
          <h3>Nothing here yet</h3>
          <p>
            Drop raw thoughts first, the theme comes later. A note can start as one line and
            grow into a content pillar without leaving this page.
          </p>
        </div>
      ) : (
        <SocialCalendar posts={shown} open={open} month={month} setMonth={setMonth} />
      )}
    </>
  );
}
