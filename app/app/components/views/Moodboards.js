'use client';

import { useMemo, useRef, useState } from 'react';
import Masthead from '../Masthead';

/**
 * Moodboards: boards by theme, each holding links, images and notes.
 *
 * Close to Are.na rather than Pinterest: the unit is a block, a board is a
 * theme, and sharing is a decision about the board rather than about each item.
 *
 * Internal by default. The client sees a board only when it is marked shared,
 * which is the same visibility column the rest of the site uses.
 */

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function Block({ block, isAdam, onDelete }) {
  const [open, setOpen] = useState(false);
  const img = block.image_url || '';
  return (
    <figure className={`mb-block mb-${block.kind}`}>
      {img ? (
        <a className="mb-media" href={block.url || '#'} target="_blank" rel="noreferrer">
          <img
            src={img}
            alt={block.title || ''}
            loading="lazy"
            onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }}
          />
        </a>
      ) : null}
      <figcaption>
        {block.kind === 'note' ? (
          <p className="mb-note">{block.note}</p>
        ) : (
          <>
            <a className="mb-title" href={block.url || '#'} target="_blank" rel="noreferrer">
              {block.title || block.domain || 'Link'}
            </a>
            {block.description && open ? <p className="mb-desc">{block.description}</p> : null}
            {block.note ? <p className="mb-desc">{block.note}</p> : null}
            <div className="mb-meta">
              {block.domain ? <span>{block.domain}</span> : null}
              {block.description ? (
                <button className="mb-more" onClick={() => setOpen((o) => !o)}>
                  {open ? 'Less' : 'More'}
                </button>
              ) : null}
              {isAdam ? (
                <button className="mb-del" onClick={() => onDelete(block.id)} title="Remove">×</button>
              ) : null}
            </div>
          </>
        )}
        {block.kind === 'note' && isAdam ? (
          <div className="mb-meta"><button className="mb-del" onClick={() => onDelete(block.id)}>×</button></div>
        ) : null}
      </figcaption>
    </figure>
  );
}

export default function Moodboards({ data, isAdam }) {
  const boards = data.boards || [];
  const blocks = data.board_blocks || [];
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [newBoard, setNewBoard] = useState(false);
  const [added, setAdded] = useState([]);
  const [extraBoards, setExtraBoards] = useState([]);
  const fileRef = useRef(null);
  /* density and cover are viewer preferences, not board data: the reference app
     (Board) stores a layout per board plus per-viewer overrides, and only the
     second half is worth copying here */
  const [cols, setCols] = useState(() => {
    if (typeof window === 'undefined') return 3;
    const n = Number(window.localStorage.getItem('mb-cols'));
    return [2, 3, 4].includes(n) ? n : 3;
  });
  function pickCols(n) {
    setCols(n);
    try { window.localStorage.setItem('mb-cols', String(n)); } catch {}
  }

  const allBoards = [...boards, ...extraBoards];
  const allBlocks = useMemo(() => [...blocks, ...added], [blocks, added]);
  const current = allBoards.find((b) => b.id === active) || allBoards[0] || null;
  const inBoard = useMemo(
    () => allBlocks.filter((b) => b.board_id === current?.id),
    [allBlocks, current]
  );

  async function call(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Failed (${r.status})`);
    return d;
  }

  async function createBoard(e) {
    e.preventDefault();
    setBusy('board'); setError('');
    const fd = new FormData(e.currentTarget);
    try {
      const d = await call('/api/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: fd.get('title'),
          theme: fd.get('theme'),
          visibility: fd.get('visibility') === 'shared' ? 'shared' : 'internal',
        }),
      });
      setExtraBoards((x) => [...x, d.board]);
      setActive(d.board.id);
      setNewBoard(false);
      e.currentTarget.reset();
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  }

  async function addLink(e) {
    e.preventDefault();
    if (!current) return;
    setBusy('link'); setError('');
    try {
      const d = await call('/api/boards/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board_id: current.id, kind: 'link', url: link }),
      });
      setAdded((x) => [...x, d.block]);
      setLink('');
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  }

  async function addNote(e) {
    e.preventDefault();
    if (!current || !note.trim()) return;
    setBusy('note'); setError('');
    try {
      const d = await call('/api/boards/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board_id: current.id, kind: 'note', note }),
      });
      setAdded((x) => [...x, d.block]);
      setNote(''); setAdding(false);
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  }

  async function upload(files) {
    if (!current || !files?.length) return;
    setBusy('upload'); setError('');
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('board_id', current.id);
      try {
        const d = await call('/api/boards/upload', { method: 'POST', body: fd });
        setAdded((x) => [...x, d.block]);
      } catch (err) { setError(err.message); }
    }
    setBusy('');
  }

  async function toggleShare() {
    if (!current || !isAdam) return;
    setBusy('share'); setError('');
    try {
      const next = current.visibility === 'shared' ? 'internal' : 'shared';
      const d = await call('/api/boards', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: current.id, visibility: next }),
      });
      setExtraBoards((x) => {
        const rest = x.filter((b) => b.id !== d.board.id);
        const base = boards.some((b) => b.id === d.board.id);
        return base ? [...rest, d.board] : [...rest, d.board];
      });
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  }

  async function removeBlock(id) {
    setError('');
    try {
      await call(`/api/boards/block?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setAdded((x) => x.filter((b) => b.id !== id));
    } catch (err) { setError(err.message); }
  }

  if (!allBoards.length) {
    return (
      <>
        <Masthead
          eyebrow="Moodboards"
          title="References, kept by theme"
          lede={<>Nothing here yet. A board is a creative direction: drop links, images and notes into it.</>}
        />
        {isAdam ? (
          <form className="mb-new" onSubmit={createBoard}>
            <label><span>Board</span><input name="title" required placeholder="Sea" /></label>
            <label className="grow"><span>Theme</span><input name="theme" placeholder="Coastal palette and horizon lines" /></label>
            <label><span>Who sees it</span>
              <select name="visibility" defaultValue="internal">
                <option value="internal">ADAM only</option>
                <option value="shared">Share with Central Yards</option>
              </select>
            </label>
            <button className="btn btn-sm" type="submit" disabled={busy === 'board'}>
              {busy === 'board' ? 'Creating' : 'Create board'}
            </button>
          </form>
        ) : (
          <div className="empty"><h3>Nothing shared yet</h3><p>Adam has not shared any boards with you.</p></div>
        )}
        {error ? <p className="ba-err">{error}</p> : null}
      </>
    );
  }

  return (
    <>
      <Masthead
        eyebrow="Moodboards"
        title="References, kept by theme"
        lede={
          <>
            Links unfurl once when they are added, so a board does not change when the source page does.
            Boards are internal unless marked shared, and sharing is per board.
          </>
        }
        count={allBoards.length}
        countLabel="Boards"
        actions={
          isAdam ? (
            <button className="btn btn-sm" onClick={() => setNewBoard((v) => !v)}>
              {newBoard ? 'Cancel' : 'New board'}
            </button>
          ) : null
        }
      />

      {newBoard && isAdam ? (
        <form className="mb-new" onSubmit={createBoard}>
          <label><span>Board</span><input name="title" required placeholder="Type in the wild" /></label>
          <label className="grow"><span>Theme</span><input name="theme" placeholder="What this direction is about" /></label>
          <label><span>Who sees it</span>
            <select name="visibility" defaultValue="internal">
              <option value="internal">ADAM only</option>
              <option value="shared">Share with Central Yards</option>
            </select>
          </label>
          <button className="btn btn-sm" type="submit" disabled={busy === 'board'}>Create</button>
        </form>
      ) : null}

      <div className="mb-wrap">
        <aside className="mb-boards">
          {allBoards.map((b) => {
            const rows = allBlocks.filter((x) => x.board_id === b.id);
            const n = rows.length;
            const cover = rows.find((x) => x.image_url)?.image_url;
            return (
              <button
                key={b.id}
                className={'mb-board' + (current?.id === b.id ? ' on' : '')}
                onClick={() => setActive(b.id)}
              >
                {cover ? (
                  <span className="mb-board-cover" style={{ backgroundImage: `url(${cover})` }} />
                ) : (
                  <span className="mb-board-cover mb-board-cover-empty" />
                )}
                <span className="mb-board-name">{b.title}</span>
                <span className="mb-board-meta">
                  {n} {n === 1 ? 'block' : 'blocks'}
                  {b.visibility === 'shared' ? ' · shared' : ''}
                </span>
              </button>
            );
          })}
        </aside>

        <section className="mb-main">
          {current ? (
            <>
              <div className="mb-bar">
                <div>
                  <h2>{current.title}</h2>
                  {current.theme ? <p className="mb-theme">{current.theme}</p> : null}
                </div>
                <div className="mb-controls">
                  <span className="mb-cols">
                    {[2, 3, 4].map((n) => (
                      <button key={n} className={cols === n ? 'on' : ''} onClick={() => pickCols(n)} title={`${n} columns`}>
                        {n}
                      </button>
                    ))}
                  </span>
                  {isAdam ? (
                    <button className="btn btn-sm" onClick={toggleShare} disabled={busy === 'share'}>
                      {current.visibility === 'shared' ? 'Shared with CY · make internal' : 'Internal · share with CY'}
                    </button>
                  ) : null}
                </div>
              </div>

              {isAdam ? (
                <>
                  <form className="mb-add" onSubmit={addLink}>
                    <input
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      placeholder="Paste a link: a site, an image, a film"
                      type="url"
                    />
                    <button className="btn btn-sm" type="submit" disabled={busy === 'link' || !link}>
                      {busy === 'link' ? 'Fetching' : 'Add link'}
                    </button>
                    <button className="btn btn-sm" type="button" onClick={() => setAdding((v) => !v)}>
                      Note
                    </button>
                    <button className="btn btn-sm" type="button" onClick={() => fileRef.current?.click()}>
                      {busy === 'upload' ? 'Uploading' : 'Upload'}
                    </button>
                    <input
                      ref={fileRef} type="file" multiple hidden
                      accept="image/*,video/mp4,application/pdf"
                      onChange={(e) => upload(e.target.files)}
                    />
                  </form>
                  {adding ? (
                    <form className="mb-noteform" onSubmit={addNote}>
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3}
                        placeholder="A thought, a direction, a thing to look at" />
                      <button className="btn btn-sm" type="submit" disabled={busy === 'note'}>Save note</button>
                    </form>
                  ) : null}
                </>
              ) : null}

              {error ? <p className="ba-err">{error}</p> : null}

              {inBoard.length === 0 ? (
                <div className="empty"><h3>Empty board</h3><p>Nothing in this direction yet.</p></div>
              ) : (
                <div className="mb-grid" style={{ columnCount: cols }}>
                  {inBoard.map((b) => (
                    <Block key={b.id} block={b} isAdam={isAdam} onDelete={removeBlock} />
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>
    </>
  );
}
