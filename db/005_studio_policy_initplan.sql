-- Evaluate request claims once for the statement. Keep all owner and non-anonymous checks.
begin;
alter policy studio_owner_read on public.studio_snapshots
  using (owner_id = (select auth.uid()) and
    (select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true'));
alter policy studio_permanent_user on storage.objects
  using (bucket_id <> 'lab-private' or
    (select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true'))
  with check (bucket_id <> 'lab-private' or
    (select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true'));
commit;
