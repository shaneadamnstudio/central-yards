import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

/**
 * Drop a file onto a board: a reference image, a screenshot, a PDF.
 *
 * Same shape as the brand upload, different bucket, and it records a block
 * rather than an asset. The file is private and opens through a signed link
 * minted at read time.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE = process.env.SITE_KEY || 'central-yards';
const BUCKET = 'moodboard';
const MAX_BYTES = 20 * 1024 * 1024;

const ALLOWED = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
  'image/heic', 'image/heif',          // phones. kept as-is: no server-side decoder for HEIF
  'video/mp4', 'application/pdf',
]);

function sb() {
  if (!URL_ || !SERVICE) return null;
  return createClient(URL_, SERVICE, { auth: { persistSession: false } });
}

function slug(t) {
  return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'file';
}

export async function POST(request) {
  const scope = (await headers()).get('x-cy-scope') || 'cy';
  if (scope !== 'adam') return NextResponse.json({ error: 'Studio only' }, { status: 403 });

  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  let form;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Expected a multipart form' }, { status: 400 });
  }

  const file = form.get('file');
  const boardId = String(form.get('board_id') || '');
  const note = String(form.get('note') || '').slice(0, 2000);

  if (!file || typeof file === 'string') return NextResponse.json({ error: 'No file attached' }, { status: 400 });
  if (!boardId) return NextResponse.json({ error: 'Which board?' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Over the 20 MB limit' }, { status: 413 });
  if (file.type && !ALLOWED.has(file.type)) {
    return NextResponse.json({ error: `That file type is not accepted (${file.type})` }, { status: 415 });
  }

  const { data: board } = await client.from('boards').select('id,visibility').eq('id', boardId).maybeSingle();
  if (!board) return NextResponse.json({ error: 'That board does not exist' }, { status: 404 });

  const ext = (file.name || '').split('.').pop()?.toLowerCase().slice(0, 5) || 'bin';
  const path = `${SITE}/${boardId}/${slug(file.name || 'reference')}-${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: upErr } = await client.storage.from(BUCKET).upload(path, buffer, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) return NextResponse.json({ error: `Upload failed: ${upErr.message}` }, { status: 500 });

  const { data: last } = await client
    .from('board_blocks').select('position').eq('board_id', boardId)
    .order('position', { ascending: false }).limit(1);

  const row = {
    id: `bb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    board_id: boardId,
    kind: 'image',
    title: (file.name || 'Reference').slice(0, 200),
    storage_path: path,
    note,
    position: (last?.[0]?.position || 0) + 10,
    visibility: board.visibility,
  };

  const { data, error } = await client.from('board_blocks').insert(row).select('*').single();
  if (error) {
    await client.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  /* sign it before returning. Without this the row goes back with an empty
     image_url, so the card the person just added renders as a filename until
     the page is reloaded: it looks like the upload failed when it did not. */
  const { data: signed } = await client.storage.from(BUCKET).createSignedUrl(path, 300);
  return NextResponse.json(
    { block: { ...data, image_url: signed?.signedUrl || '' } },
    { status: 201 },
  );
}
