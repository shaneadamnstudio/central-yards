import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { fetchPreview } from '../../../../lib/preview';

/**
 * Blocks: a link, a note, or an uploaded image, inside a board.
 *
 * A link is unfurled once, here, and what we saw is stored. The board then does
 * not depend on the source page still existing, which is the failure mode of
 * unfurling at render time.
 *
 * Studio only, for the same reason as the boards themselves.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** Cache the preview image in our own bucket.
 *
 * Hotlinking the source's og:image looked fine in testing and broke on the
 * page: several CDNs refuse a cross-origin load, so the card showed a broken
 * image icon. Fetching it once here also means the preview survives the source
 * rotating its image.
 */
async function cacheImage(client, url, referer) {
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: referer ? { Referer: referer, 'User-Agent': 'Mozilla/5.0' } : { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(t);
    const type = res.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 6 * 1024 * 1024) return null;
    const ext = type.split('/')[1].split('+')[0].replace('jpeg', 'jpg').slice(0, 4);
    const path = `previews/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await client.storage.from('moodboard').upload(path, buf, {
      contentType: type, upsert: false,
    });
    return error ? null : path;
  } catch {
    return null;
  }
}

function sb() {
  if (!URL_ || !SERVICE) return null;
  return createClient(URL_, SERVICE, { auth: { persistSession: false } });
}

async function studioOnly() {
  return ((await headers()).get('x-cy-scope') || 'cy') === 'adam';
}

export async function POST(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const boardId = String(body.board_id || '');
  const kind = String(body.kind || 'note');
  if (!boardId) return NextResponse.json({ error: 'Which board?' }, { status: 400 });
  if (!['link', 'note'].includes(kind)) {
    return NextResponse.json({ error: 'Use kind link or note, or upload a file' }, { status: 400 });
  }

  const { data: board } = await client.from('boards').select('id,visibility').eq('id', boardId).maybeSingle();
  if (!board) return NextResponse.json({ error: 'That board does not exist' }, { status: 404 });

  const { data: last } = await client
    .from('board_blocks').select('position').eq('board_id', boardId)
    .order('position', { ascending: false }).limit(1);

  const row = {
    id: `bb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    board_id: boardId,
    kind,
    position: (last?.[0]?.position || 0) + 10,
    visibility: board.visibility,
  };

  if (kind === 'note') {
    const note = String(body.note || '').trim();
    if (!note) return NextResponse.json({ error: 'An empty note is not worth saving' }, { status: 400 });
    row.note = note.slice(0, 4000);
    row.title = note.split('\n')[0].slice(0, 90);
  } else {
    const preview = await fetchPreview(body.url);
    if (!preview.ok) return NextResponse.json({ error: preview.reason || 'That link could not be read' }, { status: 400 });
    row.url = preview.url;
    row.title = (preview.title || preview.domain).slice(0, 200);
    row.description = preview.description || '';
    row.domain = preview.domain;
    if (preview.image) {
      const cached = await cacheImage(client, preview.image, preview.url);
      if (cached) row.storage_path = cached;
      else row.image_url = preview.image;   // fall back to the hotlink if it will not come
    }
    if (preview.reason) row.description = preview.description || preview.reason;
    if (body.note) row.note = String(body.note).slice(0, 2000);
  }

  const { data, error } = await client.from('board_blocks').insert(row).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  /* a cached preview lives in our bucket, so sign it before returning: the card
     should show its picture immediately, not after a reload */
  if (row.storage_path) {
    const { data: signed } = await client.storage.from('moodboard').createSignedUrl(row.storage_path, 300);
    if (signed?.signedUrl) return NextResponse.json({ block: { ...data, image_url: signed.signedUrl } }, { status: 201 });
  }
  return NextResponse.json({ block: data }, { status: 201 });
}

export async function DELETE(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Which block?' }, { status: 400 });

  /* Marked, not destroyed. The file stays in the bucket so an undo is a click
     rather than an apology, and a nightly sweep clears anything older than a
     day. A hard delete here once took a photo nobody meant to lose. */
  const { error } = await client
    .from('board_blocks')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id, undo: true });
}

/** Put a binned block back. */
export async function PATCH(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Which block?' }, { status: 400 });

  const { data, error } = await client
    .from('board_blocks')
    .update({ deleted_at: null })
    .eq('id', id)
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let block = data;
  if (block?.storage_path) {
    const { data: signed } = await client.storage.from('moodboard').createSignedUrl(block.storage_path, 300);
    if (signed?.signedUrl) block = { ...block, image_url: signed.signedUrl };
  }
  return NextResponse.json({ ok: true, block });
}
