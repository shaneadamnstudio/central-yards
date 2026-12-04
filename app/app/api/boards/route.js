import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

/**
 * Boards. Create, rename, share, reorder, delete.
 *
 * Studio only: moodboards are internal by default and sharing one with the
 * client is a deliberate act, so a client scope may read a shared board and can
 * never write here.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE = process.env.SITE_KEY || 'central-yards';

function sb() {
  if (!URL_ || !SERVICE) return null;
  return createClient(URL_, SERVICE, { auth: { persistSession: false } });
}

async function studioOnly() {
  return ((await headers()).get('x-cy-scope') || 'cy') === 'adam';
}

function slug(t) {
  return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'board';
}

export async function POST(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const title = String(body.title || '').trim();
  if (!title) return NextResponse.json({ error: 'A board needs a title' }, { status: 400 });

  const visibility = body.visibility === 'shared' ? 'shared' : 'internal';
  const { data: last } = await client.from('boards').select('position').order('position', { ascending: false }).limit(1);
  const position = (last?.[0]?.position || 0) + 10;

  const row = {
    id: `b-${slug(title)}-${Date.now()}`,
    site_key: SITE,
    title,
    theme: String(body.theme || '').trim(),
    visibility,
    position,
  };
  const { data, error } = await client.from('boards').insert(row).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: check } = await client.from('boards').select('id').eq('id', row.id).maybeSingle();
  if (!check) return NextResponse.json({ error: 'Write did not land' }, { status: 500 });
  return NextResponse.json({ board: data }, { status: 201 });
}

export async function PATCH(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const id = String(body.id || '');
  if (!id) return NextResponse.json({ error: 'Which board?' }, { status: 400 });

  const patch = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (typeof body.theme === 'string') patch.theme = body.theme.trim();
  if (body.visibility === 'shared' || body.visibility === 'internal') patch.visibility = body.visibility;
  if (Number.isFinite(body.position)) patch.position = body.position;
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
  patch.updated_at = new Date().toISOString();

  const { data, error } = await client.from('boards').update(patch).eq('id', id).select('*');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: 'Board did not exist' }, { status: 404 });

  /* sharing a board also sets its blocks, so the RLS read policy and the code
     filter cannot disagree about what the client may see */
  if (patch.visibility) {
    await client.from('board_blocks').update({ visibility: patch.visibility }).eq('board_id', id);
  }
  return NextResponse.json({ board: data[0] });
}

export async function DELETE(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Which board?' }, { status: 400 });

  /* blocks go with the board: a moodboard is the container and nothing in it
     means anything outside */
  const files = await client.from('board_blocks').select('storage_path').eq('board_id', id);
  const paths = (files.data || []).map((r) => r.storage_path).filter(Boolean);
  if (paths.length) await client.storage.from('moodboard').remove(paths);

  const { error } = await client.from('boards').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
