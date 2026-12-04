'use client';

/**
 * The brand book, rendered from cleared material.
 *
 * The client's own 88 page guide is not cleared as it stands: ten of its pages
 * carry internal working notes. Rather than publish a redacted PDF, the site
 * builds its own book from what has been cleared: the logo suite, the palette,
 * the type, and imagery, each with a download link.
 *
 * This is generic. It reads `brand_assets`; nothing here names Central Yards.
 */

import { useState } from 'react';

const SETS = ['Sea', 'Land', 'Sky', 'Life'];

function isImage(a) {
  const f = (a.format || '').toUpperCase();
  return a.kind === 'image' || ['JPEG', 'JPG', 'PNG', 'WEBP', 'SVG'].includes(f);
}

function Download({ asset, label }) {
  const href = asset.downloadUrl || asset.url;
  if (!href) return <span className="bk-dl-off">No file yet</span>;
  const external = asset.storage_kind !== 'supabase';
  return (
    <a className="bk-dl" href={href} target="_blank" rel="noreferrer">
      {label || 'Download'}
      {asset.bytes ? <span> · {Math.round(asset.bytes / 1024)} KB</span> : null}
      {external ? <span> · {asset.storage_kind}</span> : null}
    </a>
  );
}

function Swatch({ asset, onCopy }) {
  return (
    <button className="bk-swatch" onClick={() => onCopy(asset.value)} title={`Copy ${asset.value}`}>
      <span className="bk-chip" style={{ background: asset.value }} aria-hidden="true" />
      <span className="bk-swatch-name">{asset.title}</span>
      <span className="bk-swatch-hex">{asset.value}</span>
    </button>
  );
}

export default function Book({ data }) {
  const assets = data.brand_assets || [];
  const logos = assets.filter((a) => a.kind === 'logo');
  const colours = assets.filter((a) => a.kind === 'colour');
  const imagery = assets.filter((a) => isImage(a) && a.kind !== 'logo');
  const guides = assets.filter((a) => a.kind === 'guideline' || a.kind === 'brand_book');
  const [copied, setCopied] = useState('');

  function copy(hex) {
    if (!hex) return;
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopied(hex);
    setTimeout(() => setCopied(''), 1400);
  }

  const bySet = (name) => colours.filter((c) => (c.subtitle || '').toLowerCase().startsWith(name.toLowerCase()));

  return (
    <div className="bk">
      {/* ---------- cover ---------- */}
      <header className="bk-cover">
        <p className="bk-eyebrow">Brand book</p>
        <h1>Central Yards</h1>
        <p className="bk-lede">
          The system as built: marks, palette, type and imagery. Compiled from material cleared for
          the client. Everything here can be downloaded.
        </p>
        <p className="bk-fine">
          Edition 1 · {assets.length} items · the client's own 88 page guide is held back until its
          internal pages are stripped.
        </p>
      </header>

      {/* ---------- logos ---------- */}
      <section className="bk-section">
        <div className="bk-head">
          <h2>01 · Marks</h2>
          <span>{logos.length}</span>
        </div>
        <p className="bk-note">
          Four lockups. The circular mark is the primary. SVG scales cleanly; PNG copies in the
          client folder are only 319 to 597 px, so use the SVG where you can.
        </p>
        <div className="bk-logos">
          {logos.map((a) => (
            <figure className="bk-logo" key={a.id}>
              <div className="bk-logo-stage">
                {a.url ? <img src={a.url} alt={a.title} loading="lazy" /> : <span>No file</span>}
              </div>
              <figcaption>
                <strong>{a.title}</strong>
                <span>{a.subtitle}</span>
                <Download asset={a} label="Download SVG" />
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ---------- colour ---------- */}
      <section className="bk-section">
        <div className="bk-head">
          <h2>02 · Colour</h2>
          <span>{colours.length}</span>
        </div>
        <p className="bk-note">
          Sixteen colours in four sets. Hex values are taken from the guide's technical pages and
          checked against the logo fills. Click any swatch to copy its value.
          {copied ? <em className="bk-copied"> Copied {copied}</em> : null}
        </p>
        <div className="bk-sets">
          {SETS.map((name) => {
            const rows = bySet(name);
            if (!rows.length) return null;
            return (
              <div className="bk-set" key={name}>
                <h3>{name}</h3>
                <div className="bk-swatches">
                  {rows.map((c) => <Swatch key={c.id} asset={c} onCopy={copy} />)}
                </div>
              </div>
            );
          })}
        </div>
        <p className="bk-fine">
          Print caveat: the June 2026 CMYK figures are under review, so treat screen values as the
          settled ones and CMYK as provisional.
        </p>
      </section>

      {/* ---------- type ---------- */}
      <section className="bk-section">
        <div className="bk-head">
          <h2>03 · Type</h2>
        </div>
        <p className="bk-note">
          The wordmark is drawn, not set: never retype it. Supporting Chinese text is specified as
          Noto Sans TC / SC. The licensed Latin family is named in the client's guide and is not
          reproduced here, because the guide itself is not yet cleared.
        </p>
        <div className="bk-type-specimen">
          <p className="bk-spec-a">Central Yards</p>
          <p className="bk-spec-b">Activation, place, programme</p>
          <p className="bk-fine">Set in the workspace face for placement only. Not a substitute for the brand face.</p>
        </div>
        {guides.length ? (
          <div className="bk-guides">
            {guides.map((g) => (
              <div className="bk-guide" key={g.id}>
                <strong>{g.title}</strong>
                <span>{g.subtitle}</span>
                <Download asset={g} label="Open" />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* ---------- imagery ---------- */}
      <section className="bk-section">
        <div className="bk-head">
          <h2>04 · Imagery</h2>
          <span>{imagery.length}</span>
        </div>
        <p className="bk-note">
          Renders issued by Central Yards, plus the textures and shapes the identity is applied with.
          Renders are placed for reference, not for reuse in new artwork without a check.
        </p>
        <div className="bk-grid">
          {imagery.map((a) => (
            <figure className="bk-figure" key={a.id}>
              <div className="bk-stage">
                {a.url ? <img src={a.url} alt={a.title} loading="lazy" /> : <span>No file</span>}
              </div>
              <figcaption>
                <strong>{a.title}</strong>
                <span>{a.subtitle}</span>
                <Download asset={a} />
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ---------- downloads ---------- */}
      <section className="bk-section">
        <div className="bk-head">
          <h2>05 · Everything, to download</h2>
          <span>{assets.length}</span>
        </div>
        <table className="bk-table">
          <thead>
            <tr><th>Item</th><th>Kind</th><th>Format</th><th>Size</th><th /></tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id}>
                <td>{a.title}</td>
                <td>{a.kind}</td>
                <td>{a.format || '—'}</td>
                <td>{a.bytes ? `${Math.round(a.bytes / 1024)} KB` : 'link'}</td>
                <td><Download asset={a} label="Get" /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="bk-fine">
          Resident files open through a five minute signed link. Linked items open in the service
          that holds them, where access is that service's to grant.
        </p>
      </section>
    </div>
  );
}
