-- Phase 3. Apply once after 001 and 002 as the migration owner.
-- A signed-in musician can keep a private Studio without opening a public profile.
begin;
create table public.studio_snapshots (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default statement_timestamp(),
  window_start timestamptz not null default statement_timestamp(),
  window_writes integer not null default 1 check (window_writes between 1 and 60)
);
alter table public.studio_snapshots enable row level security;
revoke all on public.studio_snapshots from public, anon, authenticated;
grant select (owner_id, revision, data, updated_at) on public.studio_snapshots to authenticated;
grant select, delete on public.studio_snapshots to service_role;

create policy studio_owner_read on public.studio_snapshots for select to authenticated
  using (owner_id = (select auth.uid()) and
    coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true');

-- The caller cannot write the table directly, choose another owner or skip a revision.
-- The only definer code is in an unexposed schema, with fixed SQL and an empty path.
create function lab_private.commit_studio(p_owner uuid, p_expected integer, p_data jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  current_rev integer;
  started timestamptz;
  writes integer;
  item jsonb;
  stamp timestamptz := statement_timestamp();
begin
  if actor is null or actor is distinct from p_owner or
      coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') = 'true' then
    raise exception 'Sign in to save this Studio' using errcode='42501';
  end if;
  if p_expected is null or p_expected < 0 or p_data is null
      or jsonb_typeof(p_data) <> 'object'
      or (p_data->'schema') is distinct from '1'::jsonb
      or jsonb_typeof(p_data->'updatedAt') is distinct from 'number'
      or jsonb_typeof(p_data->'library') is distinct from 'object'
      or jsonb_typeof(p_data->'takes') is distinct from 'array' then
    raise exception 'Invalid Studio snapshot' using errcode='22023';
  end if;
  -- Allow room for PostgreSQL's jsonb text formatting over the 2 MiB client limit.
  if octet_length(p_data::text) > 3145728 or jsonb_array_length(p_data->'takes') > 2000 then
    raise exception 'Studio snapshot too large' using errcode='54000';
  end if;

  -- Serialize writes and removals per owner, including the first insert.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 3003));
  select revision, window_start, window_writes into current_rev, started, writes
    from public.studio_snapshots where owner_id = actor;
  if coalesce(current_rev,0) <> p_expected then
    raise exception 'Studio changed on another device' using errcode='PT409';
  end if;
  if started is null or started + interval '1 minute' <= stamp then
    started := stamp;
    writes := 0;
  end if;
  if writes >= 60 then
    raise exception 'Studio write limit reached' using errcode='PT429';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_data->'takes') as t(value)
    group by value->>'id' having count(*) > 1
  ) then
    raise exception 'Duplicate recording' using errcode='22023';
  end if;
  for item in select value from jsonb_array_elements(p_data->'takes') loop
    if jsonb_typeof(item) <> 'object' or
        coalesce(item->>'id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        or jsonb_typeof(item->'bytes') is distinct from 'number'
        or (item->>'bytes') !~ '^[1-9][0-9]{0,12}$'
        or jsonb_typeof(item->'mime') is distinct from 'string'
        or length(item->>'mime') > 200
        or lower(split_part(item->>'mime',';',1)) not in
          ('audio/wav','audio/x-wav','audio/mpeg','audio/webm','audio/mp4','audio/ogg',
           'video/webm','video/mp4','video/quicktime') then
      raise exception 'Invalid recording descriptor' using errcode='22023';
    end if;
    -- Storage metadata is read-only. Bytes are transferred exclusively via the Storage API.
    if not exists (
      select 1 from storage.objects o where o.bucket_id = 'lab-private'
        and o.owner_id = actor::text and o.name = actor::text || '/' || (item->>'id') || '.media'
        and o.metadata->>'size' = item->>'bytes'
        and lower(split_part(o.metadata->>'mimetype',';',1)) = lower(split_part(item->>'mime',';',1))
    ) then
      raise exception 'Recording is missing or does not match this Studio' using errcode='PT422';
    end if;
  end loop;

  if p_expected = 0 then
    insert into public.studio_snapshots(owner_id,revision,data,updated_at,window_start,window_writes)
      values (actor,1,p_data,stamp,started,1) on conflict do nothing;
  else
    update public.studio_snapshots set revision = p_expected + 1, data = p_data,
      updated_at = stamp, window_start = started, window_writes = writes+1
      where owner_id = actor and revision = p_expected;
  end if;
  if not found then
    raise exception 'Studio changed on another device' using errcode='PT409';
  end if;
  return p_expected + 1;
end;
$$;
revoke all on function lab_private.commit_studio(uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function lab_private.commit_studio(uuid,integer,jsonb) to authenticated;

create function public.save_studio_snapshot(p_owner uuid, p_expected integer, p_data jsonb)
returns integer language sql security invoker set search_path = '' as $$
  select lab_private.commit_studio(p_owner,p_expected,p_data)
$$;
revoke all on function public.save_studio_snapshot(uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.save_studio_snapshot(uuid,integer,jsonb) to authenticated;

-- Commit a new snapshot first. An older device cannot remove a referenced recording.
-- VOLATILE obtains a fresh snapshot after acquiring the same per-owner lock.
create function lab_private.studio_can_remove(object_name text)
returns boolean language plpgsql volatile security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or object_name is null or split_part(object_name,'/',1) <> actor::text then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 3003));
  return not exists (
    select 1 from public.studio_snapshots s,
      lateral jsonb_array_elements(s.data->'takes') as item
    where s.owner_id = actor and object_name = actor::text || '/' || (item->>'id') || '.media'
  );
end;
$$;
revoke all on function lab_private.studio_can_remove(text) from public, anon, authenticated;
grant execute on function lab_private.studio_can_remove(text) to authenticated;
create policy studio_preserve_referenced on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'lab-private' or lab_private.studio_can_remove(name));
create policy studio_permanent_user on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'lab-private' or
    coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true')
  with check (bucket_id <> 'lab-private' or
    coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false') <> 'true');
commit;
