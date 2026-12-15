-- Requires Supabase Storage and 001_foundation. Never add a public bucket for raw media.
begin;
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('lab-private', 'lab-private', false, array[
  'audio/wav','audio/x-wav','audio/mpeg','audio/webm','audio/mp4','audio/ogg',
  'video/webm','video/mp4','video/quicktime'
]);
-- Fail closed if other PERMISSIVE policies exist on this shared table.
create policy lab_bucket_boundary on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'lab-private' or
    (owner_id = (select auth.uid())::text and
      name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9_-]+[.][A-Za-z0-9]+$')))
  with check (bucket_id <> 'lab-private' or
    (owner_id = (select auth.uid())::text and
      name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9_-]+[.][A-Za-z0-9]+$')));
create policy lab_bucket_read on storage.objects for select to authenticated
  using (bucket_id = 'lab-private');
create policy lab_bucket_add on storage.objects for insert to authenticated
  with check (bucket_id = 'lab-private');
create policy lab_bucket_remove on storage.objects for delete to authenticated
  using (bucket_id = 'lab-private');
create policy lab_immutable_objects on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'lab-private') with check (bucket_id <> 'lab-private');
commit;
