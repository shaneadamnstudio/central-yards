import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

async function studioOnly() {
  return ((await headers()).get('x-cy-scope') || 'cy') === 'adam';
}

function sb() {
  /* the same names lib/workspace.js uses. Anything else and the route reports
     'not configured' on a perfectly connected deployment. */
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Schedule a social idea, or clear the date. Studio only. */
export async function PATCH(request) {
  if (!(await studioOnly())) return NextResponse.json({ error: 'Studio only' }, { status: 403 });
  const client = sb();
  if (!client) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const id = body.id || '';
  if (!id) return NextResponse.json({ error: 'Which idea?' }, { status: 400 });

  const patch = { scheduled_for: body.scheduled_for || null };
  if (typeof body.board_id === 'string') patch.board_id = body.board_id || null;

  const { data, error } = await client.from('social_ideas').update(patch).eq('id', id).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, idea: data });
}
