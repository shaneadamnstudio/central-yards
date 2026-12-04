-- 011: moodboards for the Social page.
--
-- Carol asked for something Pinterest-like, and the shape is closer to Are.na:
-- boards by theme, each holding blocks that are a link, an image or a note.
-- Internal to the studio by default, with a board shareable to the client.
--
-- Two tables, because a board is a container and a block is a thing in it:
--
--   boards        title, theme, visibility, position
--   board_blocks  kind (link | image | note), the url, the fetched preview,
--                 or the text of a note
--
-- Sharing is per board and uses the same `visibility` column as everywhere else,
-- so a shared board is the only way a client sees anything here. There is no
-- second permission concept to explain.
--
-- Idempotent.

begin;

create table if not exists public.boards (
  id          text primary key,
  site_key    text not null references public.sites(key) on delete cascade default 'central-yards',
  title       text not null,
  theme       text default '',
  visibility  cy_visibility not null default 'internal',
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.board_blocks (
  id            text primary key,
  board_id      text not null references public.boards(id) on delete cascade,
  kind          text not null check (kind in ('link','image','note')),
  url           text default '',          -- link target, or the uploaded file
  title         text default '',
  description   text default '',
  image_url     text default '',          -- preview image, or uploaded image
  storage_path  text default '',          -- bucket key when uploaded
  domain        text default '',          -- shown on a link card
  note          text default '',          -- for a note block
  position      int not null default 0,
  visibility    cy_visibility not null default 'internal',
  created_at    timestamptz not null default now()
);

create index if not exists boards_site_idx on public.boards(site_key, position);
create index if not exists board_blocks_board_idx on public.board_blocks(board_id, position);

alter table public.boards        enable row level security;
alter table public.board_blocks  enable row level security;

drop policy if exists boards_select on public.boards;
create policy boards_select on public.boards for select to anon
  using (visibility = 'shared');

drop policy if exists board_blocks_select on public.board_blocks;
create policy board_blocks_select on public.board_blocks for select to anon
  using (visibility = 'shared' and exists (
    select 1 from public.boards b where b.id = board_id and b.visibility = 'shared'
  ));

do $$
declare t text;
begin
  foreach t in array array['boards','board_blocks'] loop
    execute format('grant select on public.%I to anon', t);
    execute format('revoke insert, update, delete, truncate, trigger, references on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- images people drop as references
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'moodboard', 'moodboard', false, 20971520,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

commit;

select
  (select count(*) from public.boards) as boards,
  (select count(*) from public.board_blocks) as blocks,
  (select count(*) from storage.buckets where id = 'moodboard') as bucket;
