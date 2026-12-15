// Requires @electric-sql/pglite only for this isolated test. Never connects to a live database.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const c = '10000000-0000-4000-8000-000000000003';
const sql = async (statement, params = []) => (await db.query(statement, params)).rows;
const value = async (statement, params = []) => Object.values((await sql(statement,params))[0])[0];
let checks = 0;
function check(actual, expected, label) {
  assert.deepEqual(actual,expected,label);
  console.log('ok', ++checks, label);
}
async function denied(statement, params = [], code = '42501') {
  await assert.rejects(sql(statement, params), { code });
  console.log('ok', ++checks, code, statement.split(' ').slice(0,4).join(' '));
}
async function as(id) {
  await db.exec('reset role');
  await sql("select set_config('request.jwt.claim.sub', $1, false)",[id || '']);
  await db.exec('set role ' + (id ? 'authenticated' : 'anon'));
}
try {
  // Minimal compatibility fixture for Auth and Storage, deliberately without an HTTP API.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon, service_role;
    create schema storage;
    create table storage.buckets(id text primary key, name text unique, public boolean, allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets, owner_id text, name text, metadata jsonb,
      primary key (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, delete, update on storage.objects to authenticated, anon;
    -- Simulate unrelated permissive policies from another app on the same project.
    create policy unrelated_policy on storage.objects for all to authenticated, anon using (true) with check (true);
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  for (const file of ['001_foundation.sql','002_storage.sql','003_studio_sync.sql','004_restrict_event_trigger.sql','005_studio_policy_initplan.sql','006_studio_claims.sql']) {
    await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
  }
  check(await value("select public from storage.buckets where id = 'lab-private'"),false,'private bucket');
  check(await value("select count(*)::int from pg_tables where schemaname in ('public','lab_private') and rowsecurity"),24,'RLS on every application table');
  check(await value("select count(*)::int from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='public' and p.prosecdef"),0,'no public security-definer RPCs');
  for (const id of [a,b,c]) await sql('insert into auth.users values($1)',[id]);
  // Phase 3 account sync cannot depend on a public profile existing.
  const snap = {schema:1, updatedAt:123, library:{versions:[]}, takes:[]};
  const saveStudio = 'select public.save_studio_snapshot($1,$2,$3)';
  const takeId = '20000000-0000-4000-8000-000000000004';
  const path = a+'/'+takeId+'.media';
  const media = {id:takeId, bytes:50, mime:'audio/webm;codecs=opus'};
  const withTake = {...snap,takes:[media]};
  await as(null);
  await denied('select data from studio_snapshots');
  await denied(saveStudio,[a,0,snap]);
  await denied('select lab_private.commit_studio($1,$2,$3)',[a,0,snap]);
  await as(a);
  await denied('insert into studio_snapshots(owner_id,revision,data) values($1,100,$2)',[a,snap]);
  await denied('select window_writes from studio_snapshots');
  await denied('delete from studio_snapshots');
  await denied('update studio_snapshots set revision=100');
  await denied(saveStudio,[b,0,snap]);
  await denied(saveStudio,[a,0,{}],'22023');
  await denied(saveStudio,[a,0,{...snap,library:{note:'1'.repeat(3145728)}}],'54000');
  await denied(saveStudio,[a,0,withTake],'PT422');
  check(await value(saveStudio,[a,0,snap]),1,'first account snapshot without a public profile');
  await denied(saveStudio,[a,0,snap],'PT409');
  await denied(saveStudio,[a,8,snap],'PT409');
  await denied(saveStudio,[a,1,{...snap,takes:[media,media]}],'22023');
  await denied(saveStudio,[a,1,{...snap,takes:[{...media,id:'../secret'}]}],'22023');
  await sql(`insert into storage.objects(bucket_id,owner_id,name,metadata) values ('lab-private',$1,$2,$3)`,
    [a,path,{size:50,mimetype:'audio/webm'}]);
  await denied(saveStudio,[a,1,{...snap,takes:[{...media,bytes:4}]}],'PT422');
  await denied(saveStudio,[a,1,{...snap,takes:[{...media,mime:'video/mp4'}]}],'PT422');
  check(await value(saveStudio,[a,1,withTake]),2,'CAS accepts owned bytes');
  check(await value('select data from studio_snapshots'),withTake,'own private snapshot readable');
  check((await sql('delete from storage.objects where name=$1 returning name',[path])).length,0,'cannot remove referenced object');
  await sql(`select set_config('request.jwt.claims','{"is_anonymous":true}',false)`);
  check(await value('select count(owner_id)::int from studio_snapshots'),0,'anonymous JWT cannot access Studio');
  check(await value('select count(*)::int from storage.objects'),0,'anonymous JWT cannot access files');
  await denied(saveStudio,[a,2,snap]);
  await sql(`select set_config('request.jwt.claims','{}',false)`);
  await as(b);
  check(await value('select count(owner_id)::int from studio_snapshots'),0,'B cannot see A private snapshot');
  await denied('select lab_private.commit_studio($1,$2,$3)',[a,2,snap]);
  await denied(saveStudio,[a,2,snap]);
  await denied(saveStudio,[b,0,withTake],'PT422');
  check(await value(saveStudio,[b,0,snap]),1,'an independent second device account');
  await as(a);
  await denied(saveStudio,[a,1,snap],'PT409');
  check(await value('select revision from studio_snapshots'),2,'stale writer left committed revision intact');
  check(await value(saveStudio,[a,2,snap]),3,'owner can clear media references');
  check((await sql('delete from storage.objects where name=$1 returning name',[path])).length,1,'unreferenced private file removable');
  await denied(saveStudio,[a,3,withTake],'PT422');
  await sql("begin");
  await sql("savepoint studio_quota");
  for(let i=3;i<60;i++) await sql(saveStudio,[a,i,snap]);
  await denied(saveStudio,[a,60,snap],'PT429');
  await sql("rollback to savepoint studio_quota");
  await sql("commit");
  for (const [id,handle] of [[a,'case_a'],[b,'case_b'],[c,'case_c']]) {
    await as(id);
    await sql('insert into profiles(id,handle,display_name) values($1,$2,$2)',[id,handle]);
  }
  await as(a);
  await sql('insert into music_preferences(owner_id, low_midi, high_midi) values($1,48,70)',[a]);
  await denied('insert into music_preferences(owner_id) values($1)',[b]);
  await denied('update music_preferences set high_midi=35',[],'23514');
  const ar = await value("insert into arrangements(owner_id,name) values ($1, 'Study') returning id",[a]);
  const rev = await value("insert into arrangement_versions(owner_id,arrangement_id,revision,snapshot) values ($1,$2,1,'{}') returning id",[a,ar]);
  await denied("update arrangement_versions set snapshot='{}'");
  await denied("insert into arrangement_versions(owner_id,arrangement_id,revision,snapshot) values ($1,$2,1,'{}')",[a,ar],'23505');
  const rec = await value("insert into recordings(owner_id,name,version_id,mode,mime_type,duration_ms,object_path) values ($1,'Take',$2,'audio','audio/webm',4000,$3) returning id",[a,rev,a+'/take.webm']);
  await sql("insert into drafts(owner_id,recording_id,snapshot) values ($1,$2,'{}')",[a,rec]);
  await sql("insert into storage.objects values ('lab-private',$1,$2)",[a,a+'/take.webm']);
  await denied("insert into storage.objects values ('lab-private',$1,$2)",[a,b+'/take.webm']);
  await denied("insert into storage.objects values ('lab-private',$1,$2)",[a,a+'/../take.webm']);
  check(await value('select count(*)::int from storage.objects'),1,'owner reads own file');
  check((await sql("update storage.objects set name='moved' returning name")).length,0,'cannot overwrite originals');
  await denied("insert into posts(author_id,body) values($1,'publish')",[a]);
  await denied("select consume_budget($1,'llm',60,100)",[a]);
  await denied("insert into connected_music_services(owner_id,provider) values($1,'spotify')",[a]);
  await db.exec('reset role; set role service_role; begin');
  check(await value("select consume_budget($1,'llm',60,1)",[a]),true,'first budget debit');
  check(await value("select consume_budget($1,'llm',60,1)",[a]),false,'atomic cap');
  await sql('commit');
  await denied("select consume_budget($1,'llm',0,1)",[a],'22023');
  const post = await value("insert into posts(author_id,body,media_type) values($1,'test fixture','audio') returning id",[a]);
  await sql("insert into lab_private.post_sources values ($1,$2,$3)",[post,a,rec]);
  const other = await value("insert into posts(author_id,body) values($1,'test fixture') returning id",[b]);
  await denied("insert into lab_private.post_sources values ($1,$2,$3)",[other,b,rec],'23503');
  const song = await value("insert into songs(title,source,rights_basis,verified_at) values ('Test','test fixture','original',now()) returning id");
  await denied("insert into templates(song_id,official,edition,version,mapping_key,style,tone,difficulty,score,validated_at) values ($1,true,'test',1,'F','study','warmSynth','easy','{}',now())",[song],'23514');
  const template = await value(`insert into templates(song_id,official,edition,version,mapping_key,style,tone,difficulty,score,validated_at)
    values ($1,true,'test',1,'F','study','warmSynth','easy','{"phrases":[["F"]]}',now()) returning id`,[song]);
  await as(b);
  await sql("insert into bookmarks(owner_id,template_id) values ($1,$2)",[b,template]);
  check(await value('select count(*)::int from bookmarks'),1,'template can be saved privately');
  await denied("insert into bookmarks(owner_id,template_id,post_id) values ($1,$2,$3)",[b,template,post],'23514');
  check(await value('select count(*)::int from recordings'),0,'private recording metadata hidden');
  check(await value('select count(*)::int from drafts'),0,'private draft hidden');
  check(await value('select count(*)::int from music_preferences'),0,'private preferences hidden');
  check(await value('select count(*)::int from arrangement_versions'),0,'private history hidden');
  check(await value('select count(*)::int from storage.objects'),0,'private bytes hidden despite permissive policy');
  check((await sql('delete from storage.objects returning name')).length,0,'cannot delete another file');
  check((await sql("update recordings set name='changed' returning id")).length,0,'cannot rename another recording');
  await denied("insert into arrangement_versions(owner_id,arrangement_id,revision,snapshot) values ($1,$2,2,'{}')",[b,ar],'23503');
  await denied("insert into drafts(owner_id,recording_id,snapshot) values ($1,$2,'{}')",[b,rec],'23503');
  await denied('select * from lab_private.post_sources');
  await sql('insert into bookmarks(owner_id,post_id) values ($1,$2)',[b,post]);
  await sql('insert into likes(owner_id,post_id) values ($1,$2)',[b,post]);
  await sql('insert into follows(owner_id,target_id) values ($1,$2)',[b,a]);
  const reply = await value("insert into comments(owner_id,post_id,body) values ($1,$2,'test') returning id",[b,post]);
  await denied("insert into comments(owner_id,post_id,parent_id,body) values ($1,$2,$3,'test')",[b,other,reply],'23503');
  await denied("insert into reports(owner_id,target_type,target_id,reason,status) values ($1,'post',$2,'test','resolved')",[b,post]);
  await sql("begin");
  await sql("insert into reports(owner_id,target_type,target_id,reason) values ($1,'post',$2,'test')",[b,post]);
  await sql("savepoint start_rate_test");
  for (let i=0;i<9;i++) await sql("insert into reports(owner_id,target_type,target_id,reason) values ($1,'post',$2,'test')",[b,post]);
  await denied("insert into reports(owner_id,target_type,target_id,reason) values ($1,'post',$2,'test')",[b,post],'P0001');
  await sql("rollback to savepoint start_rate_test");
  await sql("commit");
  await as(null);
  check(await value('select count(*)::int from templates'),1,'guest can read approved templates');
  check(await value('select count(*)::int from posts'),2,'anonymous public feed');
  check(await value('select count(*)::int from storage.objects'),0,'anonymous private file access denied');
  await denied('select * from recordings');
  await denied('select * from messages');
  await denied("select request_chat($1,'test')",[b]);
  await as(a);
  check(await value('select count(*)::int from bookmarks'),0,'another user’s bookmarks hidden');
  check(await value('select count(*)::int from reports'),0,'another user’s reports hidden');
  const chat = await value("select request_chat($1,'test')",[b]);
  await denied("select answer_chat($1,true)",[chat]);
  await denied("insert into messages(conversation_id,sender_id,body) values($1,$2,'second')",[chat,a]);
  await as(b);
  check(await value('select count(*)::int from notifications'),1,'recipient notified of request');
  check(await value('select count(*)::int from messages'),1,'request contains only one introduction');
  await sql('select answer_chat($1,true)',[chat]);
  await sql("insert into messages(conversation_id,sender_id,body,post_id) values($1,$2,'reply',$3)",[chat,b,post]);
  await denied("insert into messages(conversation_id,sender_id,body) values($1,$2,'spoof')",[chat,a]);
  await as(c);
  check(await value('select count(*)::int from conversations'),0,'outsider cannot read inbox');
  check(await value('select count(*)::int from messages'),0,'outsider cannot read messages');
  await denied('insert into conversation_members(conversation_id,user_id) values($1,$2)',[chat,c]);
  await denied("insert into messages(conversation_id,sender_id,body) values($1,$2,'outsider')",[chat,c]);
  const declined = await value("select request_chat($1,'test')",[a]);
  await as(a);
  await sql("select answer_chat($1,false)",[declined]);
  check(await value('select count(*)::int from messages'),2,'accepted chat visible, refused request hidden');
  check(await value("select count(*)::int from notifications where kind = 'message'"),1,'message recipient notified once');
  await denied('delete from recordings where id=$1',[rec],'23503');
  await sql('insert into blocks(owner_id,blocked_id) values($1,$2)',[a,b]);
  await as(b);
  check(await value('select count(*)::int from messages'),0,'both sides lose access after blocking');
  check(await value('select count(*)::int from posts'),1,'blocked posts hidden');
  await denied("insert into messages(conversation_id,sender_id,body) values($1,$2,'blocked')",[chat,b]);
  await denied("select request_chat($1,'test')",[a]);
  await denied("insert into comments(owner_id,post_id,body) values($1,$2,'blocked')",[b,post]);
  await as(a);
  await sql('delete from blocks where owner_id=$1',[a]);
  check(await value('select count(*)::int from follows'),0,'unblocking does not restore a follow relationship');
  await sql('delete from posts where id=$1',[post]);
  await sql('delete from arrangements where id=$1',[ar]);
  check(await value('select version_id from recordings where id=$1',[rec]),null,'deleting history retains independent media');
  await sql('delete from recordings where id=$1',[rec]);
  check(await value('select recording_id from drafts'),null,'draft no longer references deleted recording');
  check((await sql('delete from storage.objects returning name')).length,1,'owner can delete own private object');
  await db.exec('reset role');
  await sql('delete from auth.users where id=$1',[a]);
  check(await value("select count(*)::int from conversation_members where user_id=$1",[a]),0,'deleting account cascades memberships');
  check(await value("select count(*)::int from lab_private.usage_counters where owner_id=$1",[a]),0,'deleting account clears usage counters');
  check(await value('select count(*)::int from studio_snapshots where owner_id=$1',[a]),0,'account deletion clears Studio');
  check(await value('select count(*)::int from studio_snapshots where owner_id=$1',[b]),1,'another Studio survives account deletion');
  console.log(checks,'checks passed');
} catch (error) {
  console.error(error.message, error.code, error.detail, error.where, error.position,
    error.query?.slice(Math.max(0, Number(error.position)-100),Number(error.position)+150));
  console.error(error.stack?.split('\n').filter(line => line.includes('test.mjs')).join('\n'));
  process.exitCode=1;
} finally {
  await db.close();
}
