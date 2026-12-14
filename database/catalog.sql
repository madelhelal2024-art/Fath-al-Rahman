-- Non-confidential catalog metadata only. Files and decryption keys stay in the portal.
-- The archive digest separates editions so old and new deployments can coexist.
create table abrar.lesson_catalog (
  edition text not null check (edition ~ '^[a-f0-9]{64}$'),
  lesson_id smallint not null check (lesson_id between 1 and 51),
  title text not null check (length(title) between 1 and 150),
  group_id smallint not null check (group_id between 0 and 5),
  first_page smallint not null check (first_page>0),
  last_page smallint not null check (last_page>=first_page),
  cards smallint not null check (cards>0),
  exercises smallint not null check (exercises>0),
  reading_audio boolean not null,
  listening smallint not null check (listening>0),
  practice smallint not null check (practice>1),
  matching smallint not null check (matching>=0),
  placement smallint not null check (placement>=0),
  primary key (edition,lesson_id)
);
alter table abrar.lesson_catalog enable row level security;
revoke all on abrar.lesson_catalog from public,anon,authenticated;
grant select on abrar.lesson_catalog to anon;
create policy read_course_metadata on abrar.lesson_catalog for select to anon using (true);
create function public.abrar_catalog_v2(archive_sha text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',lesson_id,'title',title,'group',group_id,'first',first_page,'last',last_page,
   'cards',cards,'exercises',exercises,'audio',reading_audio,'listening',listening,
   'practice',practice,'matching',matching,'placement',placement
 ) order by lesson_id),'[]'::jsonb)
 from abrar.lesson_catalog where edition=archive_sha;
$$;
revoke all on function public.abrar_catalog_v2(text) from public,anon,authenticated;
grant execute on function public.abrar_catalog_v2(text) to anon;
notify pgrst,'reload schema';
