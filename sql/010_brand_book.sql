-- 010: brand book as a page, and images as a kind.
--
-- The client's 88 page guide is not cleared: ten pages carry internal working
-- notes. Rather than publish a redacted PDF or wait for R2, the site renders its
-- own brand book from the cleared material: the logo suite, the palette, the
-- type, and imagery, each with a download link.
--
-- That needs one thing: `image` as an asset kind, for renders, textures and
-- shapes that belong in the book but are not logos.

begin;

alter table public.brand_assets drop constraint if exists brand_assets_kind_check;
alter table public.brand_assets add constraint brand_assets_kind_check
  check (kind in ('brand_book','colour','guideline','video','logo','image','other'));

commit;

select
  (select count(*) from public.brand_assets) as assets,
  (select string_agg(distinct kind, ', ' order by kind) from public.brand_assets) as kinds;
