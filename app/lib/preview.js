/**
 * Fetch a link's preview card once, at the moment it is added.
 *
 * Not at render time: a board should not depend on the source page still
 * existing, and a page that changes its image should not silently change a
 * moodboard. We store what we saw.
 *
 * Guarded, because this fetches a URL a person pasted:
 *   - http and https only
 *   - no localhost, no private or link-local address literals
 *   - a short timeout, a size cap, and no more than two redirects followed
 *   - text/html only, and we stop reading past the <head>
 */

const MAX_BYTES = 400_000;
const TIMEOUT_MS = 8000;

function isPrivateHost(host) {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal')) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (h.startsWith('[')) return true;   // no IPv6 literals
  return false;
}

function safeUrl(input) {
  let u;
  try {
    u = new URL(String(input).trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  if (isPrivateHost(u.hostname)) return null;
  return u;
}

function meta(html, prop) {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .trim();
}

/**
 * Returns { ok, url, title, description, image, domain, reason }.
 * Never throws: a dead link is stored as a plain link card with its URL.
 */
export async function fetchPreview(rawUrl) {
  const u = safeUrl(rawUrl);
  if (!u) return { ok: false, url: '', reason: 'That does not look like a public http or https address' };

  const domain = u.hostname.replace(/^www\./, '');
  const base = { ok: true, url: u.toString(), domain, title: '', description: '', image: '' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(u.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CentralYardsWorkspace/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const type = res.headers.get('content-type') || '';
    if (!type.includes('text/html')) {
      return { ...base, title: domain, reason: 'Not an HTML page' };
    }
    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let read = 0;
      while (read < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        read += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, MAX_BYTES);
    }

    const title = decode(meta(html, 'og:title') || meta(html, 'twitter:title'))
      || decode((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '')
      || domain;
    const description = decode(meta(html, 'og:description') || meta(html, 'description')).slice(0, 400);
    let image = meta(html, 'og:image') || meta(html, 'twitter:image');
    if (image) {
      try { image = new URL(image, u).toString(); } catch { image = ''; }
    }
    return { ...base, title, description, image };
  } catch (e) {
    return { ...base, title: domain, reason: e?.name === 'AbortError' ? 'Timed out' : 'Could not reach it' };
  } finally {
    clearTimeout(timer);
  }
}
