'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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

function Block({ block, isAdam, onDelete, onExpand }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const img = block.image_url || '';
  const name = block.title || 'File';
  const heic = /\.(heic|heif)$/i.test(name) || /\.(heic|heif)$/i.test(block.storage_path || '');

  return (
    <figure className={`mb-block mb-${block.kind}`}>
      {img && !failed ? (
        <button
          className="mb-media"
          type="button"
          onClick={() => onExpand?.(block)}
          title="Open larger"
          aria-label={`Open ${name} larger`}
        >
          <img src={img} alt={name} loading="lazy" onError={() => setFailed(true)} />
          <span className="mb-expand" aria-hidden="true">Open</span>
        </button>
      ) : block.kind === 'image' && !failed ? (
        <div className="mb-noimg">
          <b>{heic ? 'HEIC' : 'File'}</b>
          <span>{heic ? 'Opens on a phone or in Preview. Browsers cannot show it.' : 'No preview available'}</span>
          {block.url ? <a href={block.url} target="_blank" rel="noreferrer">Open the file</a> : null}
        </div>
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

export default function Moodboards({ data, isAdam, focusBoard, switcher }) {
  const boards = data.boards || [];
  const blocks = data.board_blocks || [];
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  /* one box, like Are.na's capture field: paste a link, type a thought, or drop
     a file. Three buttons made the person choose before they had decided what
     the thing was. */
  const [entry, setEntry] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [layout, setLayout] = useState(() => {
    if (typeof window === 'undefined') return 'masonry';
    return window.localStorage.getItem('mb-layout') || 'masonry';
  });
  function pickLayout(v) {
    setLayout(v);
    try { window.localStorage.setItem('mb-layout', v); } catch {}
  }
  const [newBoard, setNewBoard] = useState(false);
  const [added, setAdded] = useState([]);
  /* ids removed in this session. Filtering `added` alone left server-loaded
     blocks on screen after a successful delete, so the × looked broken. */
  const [removed, setRemoved] = useState([]);
  const [undo, setUndo] = useState(null);
  const undoTimer = useRef(null);
  const [extraBoards, setExtraBoards] = useState([]);
  const [zoom, setZoom] = useState(null);

  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setZoom(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);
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

  /* the drawer can hand us a board to open. This runs after allBoards exists:
     referencing it above the declaration is a render-time crash, which is how
     the whole Social tab went blank for a minute. */
  useEffect(() => {
    if (focusBoard && allBoards.some((b) => b.id === focusBoard)) setActive(focusBoard);
  }, [focusBoard, allBoards]);
  const allBlocks = useMemo(() => [...blocks, ...added], [blocks, added]);
  const current = allBoards.find((b) => b.id === active) || allBoards[0] || null;
  const inBoard = useMemo(
    () => allBlocks.filter((b) => b.board_id === current?.id && !removed.includes(b.id)),
    [allBlocks, current, removed]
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

  /* A pasted string is a link if it parses as http(s), and a note otherwise.
     That is the whole classifier: it is predictable, and the person can see
     which it will be from what they typed. */
  async function addEntry(e) {
    e?.preventDefault();
    if (!current || !entry.trim()) return;
    const raw = entry.trim();
    const looksLikeUrl = /^https?:\/\//i.test(raw) || (/^[^\s]+\.[a-z]{2,}(\/|$)/i.test(raw) && !raw.includes(' '));
    const kind = looksLikeUrl ? 'link' : 'note';
    setBusy('entry'); setError('');
    try {
      const d = await call('/api/boards/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board_id: current.id,
          kind,
          url: kind === 'link' ? (raw.startsWith('http') ? raw : `https://${raw}`) : undefined,
          note: kind === 'note' ? raw : undefined,
        }),
      });
      setAdded((x) => [...x, d.block]);
      setEntry('');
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
    const gone = [...added, ...(data.board_blocks || [])].find((b) => b.id === id);
    try {
      await call(`/api/boards/block?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setRemoved((r) => [...r, id]);
      setAdded((x) => x.filter((b) => b.id !== id));
      setUndo({ id, title: gone?.title || gone?.note || 'That block' });
      clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), 9000);
    } catch (err) { setError(err.message); }
  }

  async function undoRemove() {
    if (!undo) return;
    const { id } = undo;
    clearTimeout(undoTimer.current);
    setUndo(null);
    try {
      const d = await call(`/api/boards/block?id=${encodeURIComponent(id)}`, { method: 'PATCH' });
      setRemoved((r) => r.filter((x) => x !== id));
      if (d.block) setAdded((x) => [...x, d.block]);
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
        {switcher}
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

      {switcher}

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
                    {['masonry', 'grid', 'list'].map((l) => (
                      <button key={l} className={layout === l ? 'on' : ''} onClick={() => pickLayout(l)} title={`${l} layout`}>
                        {l}
                      </button>
                    ))}
                  </span>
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
                <form
                  className={'mb-add' + (dragOver ? ' over' : '')}
                  onSubmit={addEntry}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault(); setDragOver(false);
                    if (e.dataTransfer?.files?.length) upload(e.dataTransfer.files);
                  }}
                  onPaste={(e) => {
                    const f = e.clipboardData?.files;
                    if (f?.length) { e.preventDefault(); upload(f); }
                  }}
                >
                  <input
                    value={entry}
                    onChange={(e) => setEntry(e.target.value)}
                    placeholder="Paste a link, type a thought, or drop a file"
                  />
                  <button className="btn btn-sm" type="submit" disabled={busy === 'entry' || !entry.trim()}>
                    {busy === 'entry' ? 'Adding' : 'Add'}
                  </button>
                  <button className="btn btn-sm" type="button" onClick={() => fileRef.current?.click()}>
                    {busy === 'upload' ? 'Uploading' : 'File'}
                  </button>
                  <input
                    ref={fileRef} type="file" multiple hidden
                    accept="image/*,video/mp4,application/pdf"
                    onChange={(e) => upload(e.target.files)}
                  />
                </form>
              ) : null}

              {error ? <p className="ba-err">{error}</p> : null}

              {inBoard.length === 0 ? (
                <div className="empty"><h3>Empty board</h3><p>Nothing in this direction yet.</p></div>
              ) : (
                <div
                  className={'mb-grid mb-layout-' + layout}
                  style={layout === 'masonry' ? { columnCount: cols } : layout === 'grid' ? { '--cols': cols } : undefined}
                >
                  {inBoard.map((b) => (
                    <Block key={b.id} block={b} isAdam={isAdam} onDelete={removeBlock} onExpand={setZoom} />
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>

      {undo ? (
        <div className="mb-undo" role="status">
          <span>Removed {String(undo.title).slice(0, 40)}</span>
          <button className="btn btn-sm" onClick={undoRemove}>Undo</button>
        </div>
      ) : null}

      {zoom ? (
        <div className="mb-zoom" role="dialog" aria-modal="true" onClick={() => setZoom(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={zoom.image_url} alt={zoom.title || ''} />
            <figcaption>
              <span>{zoom.title || ''}</span>
              <span className="mb-zoom-meta">
                {zoom.domain || zoom.kind}
                {zoom.url ? <> · <a href={zoom.url} target="_blank" rel="noreferrer">Source</a></> : null}
              </span>
              <button className="btn btn-sm" onClick={() => setZoom(null)}>Close</button>
            </figcaption>
          </figure>
        </div>
      ) : null}
    </>
  );
}
