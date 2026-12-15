-- Use the canonical scalar subquery form for both JWT claim lookups. Keeping
-- casts outside the subquery also allows the hosted policy advisor to recognize it.
begin;
alter policy studio_owner_read on public.studio_snapshots
  using (owner_id = (select auth.uid()) and
    coalesce(nullif((select current_setting('request.jwt.claims',true)),'')::jsonb->>'is_anonymous','false') <> 'true');
commit;
