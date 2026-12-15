-- Apply once to an empty Supabase project as the migration owner, never from the web app.
begin;
create schema lab_private;
revoke all on schema lab_private from public, anon, authenticated;
grant usage on schema lab_private to authenticated, service_role;

-- Only public profile fields belong here. Auth holds email, sessions and login identities.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,32}$'),
  display_name text not null check (length(btrim(display_name)) between 1 and 64),
  avatar_url text check (avatar_url like 'https://%' and length(avatar_url) <= 2048),
  bio text not null default '' check (length(bio) <= 600),
  interests text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.music_preferences (
  owner_id uuid primary key references public.profiles on delete cascade,
  low_midi smallint check (low_midi between 0 and 127),
  high_midi smallint check (high_midi between 0 and 127),
  tones text[] not null default '{}', styles text[] not null default '{}',
  gesture_preferences jsonb not null default '{}' check (jsonb_typeof(gesture_preferences) = 'object'),
  practice_speed numeric check (practice_speed between 0.25 and 2),
  check ((low_midi is null) = (high_midi is null) and low_midi <= high_midi)
);
create table public.blocks (
  owner_id uuid not null references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key(owner_id, blocked_id), check (owner_id <> blocked_id)
);
create index blocks_by_target on public.blocks(blocked_id, owner_id);

-- Published catalog snapshots only. Keep unreviewed material in private arrangements.
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  artist text, source text not null check (btrim(source) <> ''),
  rights_basis text not null check (rights_basis in ('original','public_domain','licensed')),
  verified_at timestamptz not null
);
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs,
  creator_id uuid references public.profiles on delete cascade,
  official boolean not null default false,
  edition text not null, version integer not null check (version > 0),
  mapping_key text not null, style text not null, tone text not null,
  difficulty text not null, cover_url text, preview_url text,
  score jsonb not null check (jsonb_typeof(score) = 'object' and score ? 'phrases'
    and jsonb_typeof(score->'phrases') = 'array' and jsonb_array_length(score->'phrases') > 0),
  timing_source text, validated_at timestamptz not null,
  published_at timestamptz not null default now(),
  check (official or creator_id is not null),
  unique (song_id, edition, version)
);
create index templates_by_creator on public.templates(creator_id, published_at desc);
create table public.arrangements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  template_id uuid references public.templates on delete set null,
  name text not null check (length(btrim(name)) between 1 and 180),
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create table public.arrangement_versions (
  id uuid primary key default gen_random_uuid(),
  arrangement_id uuid not null, owner_id uuid not null,
  revision integer not null check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (arrangement_id, owner_id) references public.arrangements(id, owner_id) on delete cascade,
  unique (arrangement_id, revision), unique (id, owner_id)
);
create table public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  version_id uuid,
  mode text not null check (mode in ('self_paced','guided','free')),
  started_at timestamptz not null default now(),
  duration_ms integer check (duration_ms >= 0),
  foreign key (version_id, owner_id) references public.arrangement_versions(id, owner_id)
    on delete set null (version_id)
);
create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  version_id uuid,
  name text not null check (length(btrim(name)) between 1 and 180),
  mode text not null check (mode in ('audio','camera','starfield')),
  mime_type text not null check (mime_type ~ '^(audio|video)/'),
  aspect text check (aspect in ('9:16','16:9','1:1')),
  duration_ms integer not null check (duration_ms > 0),
  object_path text not null unique,
  created_at timestamptz not null default now(),
  check (object_path ~ ('^' || owner_id::text || '/[A-Za-z0-9_-]+[.][A-Za-z0-9]+$')),
  check ((mode = 'audio') = (aspect is null) and (mode = 'audio') = (mime_type like 'audio/%')),
  foreign key (version_id, owner_id) references public.arrangement_versions(id, owner_id)
    on delete set null (version_id),
  unique (id, owner_id)
);
create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  recording_id uuid, snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  saved_at timestamptz not null default now(),
  foreign key (recording_id, owner_id) references public.recordings(id, owner_id)
    on delete set null (recording_id)
);
create table public.connected_music_services (
  owner_id uuid not null references public.profiles on delete cascade,
  provider text not null check (provider in ('apple_music','spotify','netease')),
  scopes text[] not null default '{}', connected_at timestamptz not null default now(),
  expires_at timestamptz, primary key (owner_id, provider)
);
-- No provider tokens, model keys, raw recordings or private object paths in public posts.
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles on delete cascade,
  body text not null default '' check (length(body) <= 5000),
  media_type text check (media_type in ('audio','video')),
  reusable_template_id uuid references public.templates on delete set null,
  published_at timestamptz not null default now(),
  check (btrim(body) <> '' or media_type is not null),
  unique (id, author_id)
);
create index posts_feed on public.posts(published_at desc, id);
create index posts_creator on public.posts(author_id, published_at desc);
create table lab_private.post_sources (
  post_id uuid primary key, author_id uuid not null, recording_id uuid not null,
  foreign key (post_id, author_id) references public.posts(id, author_id) on delete cascade,
  foreign key (recording_id, author_id) references public.recordings(id, owner_id) on delete no action deferrable initially deferred
);
create table public.likes (
  owner_id uuid not null references public.profiles on delete cascade,
  post_id uuid not null references public.posts on delete cascade,
  created_at timestamptz not null default now(), primary key(owner_id, post_id)
);
create index likes_by_post on public.likes(post_id);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  post_id uuid not null references public.posts on delete cascade,
  parent_id uuid, body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  unique (id, post_id), check (id <> parent_id),
  foreign key (parent_id, post_id) references public.comments(id, post_id) on delete cascade
);
create index comments_by_post on public.comments(post_id, created_at);
create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  post_id uuid references public.posts on delete cascade,
  template_id uuid references public.templates on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, template_id) = 1),
  unique (owner_id, post_id), unique (owner_id, template_id)
);
create table public.follows (
  owner_id uuid not null references public.profiles on delete cascade,
  target_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  check (owner_id <> target_id), primary key (owner_id, target_id)
);
create index follows_by_target on public.follows(target_id);

-- A direct conversation has exactly two distinct participants and one pending introduction.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  initiator uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  state text not null default 'pending' check (state in ('pending','accepted','declined')),
  created_at timestamptz not null default now(), check (initiator <> recipient)
);
create unique index one_direct_thread on public.conversations
  (least(initiator,recipient), greatest(initiator,recipient));
create table public.conversation_members (
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  last_read_at timestamptz, primary key (conversation_id, user_id)
);
create index member_inbox on public.conversation_members(user_id, conversation_id);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null, sender_id uuid not null,
  body text not null default '' check (length(body) <= 4000),
  post_id uuid references public.posts on delete cascade,
  template_id uuid references public.templates on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, template_id) <= 1),
  check (btrim(body) <> '' or num_nonnulls(post_id, template_id) = 1),
  foreign key (conversation_id, sender_id) references public.conversation_members on delete cascade
);
create index message_history on public.messages(conversation_id, created_at desc, id);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  actor_id uuid references public.profiles on delete cascade,
  kind text not null check (kind in ('like','comment','reply','follow','chat_request','message','system')),
  post_id uuid references public.posts on delete cascade,
  conversation_id uuid references public.conversations on delete cascade,
  created_at timestamptz not null default now(), read_at timestamptz,
  foreign key (conversation_id, owner_id) references public.conversation_members on delete cascade
);
create index notifications_inbox on public.notifications(owner_id, created_at desc);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  target_type text not null check (target_type in ('profile','post','comment','message','template')),
  target_id uuid not null, reason text not null check (length(btrim(reason)) between 1 and 2000),
  status text not null default 'new' check (status in ('new','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index reports_queue on public.reports(status, created_at);

-- An atomic, fixed-window budget. Only a trusted service chooses user, limit and window.
create table lab_private.usage_counters (
  owner_id uuid not null references public.profiles on delete cascade,
  action text not null, bucket timestamptz not null, used bigint not null check (used > 0),
  primary key(owner_id, action, bucket)
);
create function public.consume_budget(p_user uuid, p_action text, p_seconds integer, p_cap integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_cap is null or p_cap < 1 or p_seconds is null or p_seconds not between 1 and 86400
      or p_action is null or p_action !~ '^[a-z0-9_]{1,48}$' then
    raise exception 'invalid budget settings' using errcode = '22023';
  end if;
  insert into lab_private.usage_counters as c(owner_id, action, bucket, used)
    values (p_user, p_action, to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds), 1)
    on conflict (owner_id, action, bucket)
    do update set used = c.used + 1 where c.used < p_cap;
  return found;
end;
$$;
revoke all on function public.consume_budget(uuid,text,integer,integer) from public, anon, authenticated;
grant execute on function public.consume_budget(uuid,text,integer,integer) to service_role;
revoke all on all tables in schema lab_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema lab_private to service_role;
alter table lab_private.usage_counters enable row level security;
alter table lab_private.post_sources enable row level security;

-- Default-deny first, including projects with broad default grants on schema public.
do $$
declare t text;
begin
  foreach t in array array['profiles','music_preferences','blocks','songs','templates','arrangements',
    'arrangement_versions','practice_sessions','recordings','drafts','connected_music_services',
    'posts','likes','comments','bookmarks','follows','conversations','conversation_members',
    'messages','notifications','reports']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end;
$$;

-- These predicates always use the caller's identity. Never take an arbitrary viewer ID.
create function lab_private.visible(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.blocks b
    where (b.owner_id = auth.uid() and b.blocked_id = person)
       or (b.owner_id = person and b.blocked_id = auth.uid()))
$$;
create function lab_private.in_chat(thread uuid, writing boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c join public.conversation_members m on m.conversation_id = c.id
    where c.id = thread and m.user_id = auth.uid() and m.user_id in (c.initiator, c.recipient)
      and c.state <> 'declined' and (not writing or c.state = 'accepted')
      and lab_private.visible(c.initiator) and lab_private.visible(c.recipient))
$$;
revoke all on all functions in schema lab_private from public, anon, authenticated;
grant usage on schema lab_private to anon;
grant execute on function lab_private.visible(uuid) to anon, authenticated;
grant execute on function lab_private.in_chat(uuid,boolean) to authenticated;

grant select on public.profiles, public.songs, public.templates, public.posts, public.likes,
  public.comments, public.follows to anon, authenticated;
create policy read_profiles on public.profiles for select to anon, authenticated
  using (lab_private.visible(id));
grant insert (id, handle, display_name, bio, avatar_url, interests),
  update (handle, display_name, bio, avatar_url, interests) on public.profiles to authenticated;
create policy create_self on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy edit_self on public.profiles for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
create policy catalog on public.songs for select to anon, authenticated using (true);
create policy catalog on public.templates for select to anon, authenticated using (lab_private.visible(creator_id));
create policy read_post on public.posts for select to anon, authenticated using (lab_private.visible(author_id));
grant delete on public.posts to authenticated;
create policy unpublish on public.posts for delete to authenticated using (author_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['music_preferences','blocks','arrangement_versions','practice_sessions','recordings','drafts']
  loop
    execute format('grant select, insert, delete on public.%I to authenticated', t);
    execute format('create policy only_owner on public.%I for all to authenticated
      using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
  end loop;
end;
$$;
-- Versions are append-only. An owner removes history by deleting the parent arrangement.
revoke delete on public.arrangement_versions from authenticated;
grant update (low_midi, high_midi, tones, styles, gesture_preferences, practice_speed) on public.music_preferences to authenticated;
grant update (name) on public.recordings to authenticated;
grant update (snapshot, saved_at, recording_id) on public.drafts to authenticated;
grant update (duration_ms) on public.practice_sessions to authenticated;
grant select, insert, delete, update (name) on public.arrangements to authenticated;
create policy private_arrangements on public.arrangements for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid())
      and (template_id is null or exists (select 1 from public.templates t where t.id = template_id)));
grant select on public.connected_music_services to authenticated;
create policy read_connections on public.connected_music_services for select to authenticated
  using (owner_id = (select auth.uid()));

grant insert (owner_id, post_id), delete on public.likes to authenticated;
grant insert (owner_id, post_id, parent_id, body), delete on public.comments to authenticated;
grant insert (owner_id, target_id), delete on public.follows to authenticated;
grant select, insert (owner_id, post_id, template_id), delete on public.bookmarks to authenticated;
create policy own_bookmarks on public.bookmarks for select to authenticated using (owner_id = (select auth.uid()));
create policy save_bookmark on public.bookmarks for insert to authenticated with check (owner_id = (select auth.uid())
  and (exists (select 1 from public.posts p where p.id = post_id)
    or exists (select 1 from public.templates t where t.id = template_id)));
create policy follow_visible on public.follows for select to anon, authenticated
  using (lab_private.visible(owner_id) and lab_private.visible(target_id));
create policy follow_person on public.follows for insert to authenticated
  with check (owner_id = (select auth.uid()) and lab_private.visible(target_id));
do $$
declare t text;
begin
  foreach t in array array['follows','likes','comments','bookmarks'] loop
    execute format('create policy remove_own on public.%I for delete to authenticated
      using (owner_id = (select auth.uid()))', t);
  end loop;
  foreach t in array array['likes','comments'] loop
    execute format('create policy visible_reply on public.%I for select to anon, authenticated
      using (lab_private.visible(owner_id) and exists (select 1 from public.posts p where p.id = post_id))', t);
    execute format('create policy own_reply on public.%I for insert to authenticated
      with check (owner_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id))', t);
  end loop;
end;
$$;

-- No client grants to add members, change the participants, or accept on someone else's behalf.
grant select on public.conversations, public.conversation_members, public.messages to authenticated;
create policy inbox on public.conversations for select to authenticated using (lab_private.in_chat(id, false));
create policy my_membership on public.conversation_members for select to authenticated
  using (user_id = (select auth.uid()) and lab_private.in_chat(conversation_id, false));
grant update (last_read_at) on public.conversation_members to authenticated;
create policy mark_read on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid()) and lab_private.in_chat(conversation_id, false))
  with check (user_id = (select auth.uid()) and last_read_at <= now());
create policy read_messages on public.messages for select to authenticated using (lab_private.in_chat(conversation_id, false));
grant insert (conversation_id, sender_id, body, post_id, template_id), delete on public.messages to authenticated;
create policy send_message on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and lab_private.in_chat(conversation_id, true)
  and (post_id is null or exists (select 1 from public.posts p where p.id = post_id))
  and (template_id is null or exists (select 1 from public.templates t where t.id = template_id)));
create policy remove_message on public.messages for delete to authenticated
  using (sender_id = (select auth.uid()) and lab_private.in_chat(conversation_id, false));

create function lab_private.request_chat(target uuid, introduction text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare chat uuid; caller uuid := auth.uid();
begin
  if caller is null or caller = target or not lab_private.visible(target) then
    raise exception 'unavailable recipient' using errcode = '42501';
  end if;
  if not public.consume_budget(caller, 'chat_request', 3600, 20) then
    raise exception 'request limit reached' using errcode = 'P0001';
  end if;
  insert into public.conversations(initiator, recipient) values (caller, target) returning id into chat;
  insert into public.conversation_members(conversation_id, user_id) values (chat, caller), (chat, target);
  insert into public.messages(conversation_id, sender_id, body) values (chat, caller, introduction);
  insert into public.notifications(owner_id, actor_id, kind, conversation_id)
    values (target, caller, 'chat_request', chat);
  return chat;
end;
$$;
create function lab_private.answer_chat(thread uuid, accept_request boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set state = case when accept_request then 'accepted' else 'declined' end
    where id = thread and recipient = auth.uid() and state = 'pending' and lab_private.in_chat(id,false);
  if not found then raise exception 'no pending request' using errcode = '42501'; end if;
end;
$$;
revoke all on function lab_private.request_chat(uuid,text), lab_private.answer_chat(uuid,boolean) from public, anon, authenticated;
grant execute on function lab_private.request_chat(uuid,text), lab_private.answer_chat(uuid,boolean) to authenticated;
-- Only invoker wrappers are reachable through the public Data API.
create function public.request_chat(target uuid, introduction text) returns uuid
language sql security invoker set search_path = '' as $$
  select lab_private.request_chat(target, introduction)
$$;
create function public.answer_chat(thread uuid, accept_request boolean) returns void
language sql security invoker set search_path = '' as $$
  select lab_private.answer_chat(thread, accept_request)
$$;
revoke all on function public.request_chat(uuid,text), public.answer_chat(uuid,boolean) from public, anon, authenticated;
grant execute on function public.request_chat(uuid,text), public.answer_chat(uuid,boolean) to authenticated;

grant select, update (read_at), delete on public.notifications to authenticated;
create policy my_notifications on public.notifications for all to authenticated
  using (owner_id = (select auth.uid()) and lab_private.visible(actor_id)
    and (conversation_id is null or lab_private.in_chat(conversation_id,false)))
  with check (owner_id = (select auth.uid()) and read_at <= now());
grant select, insert (owner_id, target_type, target_id, reason) on public.reports to authenticated;
create policy read_reports on public.reports for select to authenticated using (owner_id = (select auth.uid()));
create policy file_report on public.reports for insert to authenticated with check (owner_id = (select auth.uid())
  and case target_type
    when 'profile' then exists (select 1 from public.profiles p where p.id = target_id)
    when 'post' then exists (select 1 from public.posts p where p.id = target_id)
    when 'comment' then exists (select 1 from public.comments c where c.id = target_id)
    when 'message' then exists (select 1 from public.messages m where m.id = target_id)
    when 'template' then exists (select 1 from public.templates t where t.id = target_id)
    else false end);
-- Enforce limits below the Data API, even when a client bypasses the UI.
create function lab_private.limit_writes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and
      not public.consume_budget(auth.uid(), tg_table_name, tg_argv[0]::integer, tg_argv[1]::integer) then
    raise exception 'write limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function lab_private.limit_writes() from public, anon, authenticated;
create trigger message_rate before insert on public.messages for each row execute function lab_private.limit_writes('60','60');
create trigger comment_rate before insert on public.comments for each row execute function lab_private.limit_writes('60','20');
create trigger like_rate before insert on public.likes for each row execute function lab_private.limit_writes('60','60');
create trigger follow_rate before insert on public.follows for each row execute function lab_private.limit_writes('60','30');
create trigger report_rate before insert on public.reports for each row execute function lab_private.limit_writes('3600','10');

create function lab_private.break_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows where (owner_id = new.owner_id and target_id = new.blocked_id)
    or (owner_id = new.blocked_id and target_id = new.owner_id);
  return new;
end;
$$;
revoke all on function lab_private.break_follow() from public, anon, authenticated;
create trigger stop_follows after insert on public.blocks for each row execute function lab_private.break_follow();

create function lab_private.notify_recipient() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications(owner_id, actor_id, kind, conversation_id)
    select m.user_id, new.sender_id, 'message', m.conversation_id
    from public.conversation_members m join public.conversations c on c.id = m.conversation_id
    where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id and c.state = 'accepted';
  return new;
end;
$$;
revoke all on function lab_private.notify_recipient() from public, anon, authenticated;
create trigger notify_message after insert on public.messages for each row execute function lab_private.notify_recipient();

create index arrangements_by_owner on public.arrangements(owner_id, created_at desc);
create index sessions_by_owner on public.practice_sessions(owner_id, started_at desc);
create index recordings_by_owner on public.recordings(owner_id, created_at desc);
create index drafts_by_owner on public.drafts(owner_id, saved_at desc);
commit;
