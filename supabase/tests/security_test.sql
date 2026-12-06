-- Security tests for the RLS / guard-trigger / PIN-unlock model.
-- Run: ./supabase/tests/run.sh   (plain Postgres 15+, see README)
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on

create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if not cond then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;

-- Runs SQL as the current role; passes if it raises (any error).
create or replace function pg_temp.fails(q text, label text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    raise notice 'PASS: % (blocked: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (was allowed)', label;
end $$;

-- Rows affected by a statement (RLS silently filters UPDATE/DELETE → 0 rows).
create or replace function pg_temp.affected(q text) returns int language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------- fixtures
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001', 'parent-a@example.com'),
                              ('bbbbbbbb-0000-0000-0000-000000000002', 'parent-b@example.com');
select pg_temp.ok((select count(*) from public.profiles) = 2, 'signup trigger creates profiles');

-- act as parent A (kid mode: no unlock yet)
set role authenticated;
set request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';

select pg_temp.fails($q$ select pin_hash from public.profiles $q$, 'pin_hash column is unreadable');
select pg_temp.fails($q$ update public.profiles set pin_hash = 'x' $q$, 'pin_hash column is unwritable');
select pg_temp.fails($q$ insert into public.kids (parent_id, name) values (auth.uid(), 'Sneaky') $q$, 'cannot add kid while locked');

select public.set_parent_pin('1234');
select pg_temp.fails($q$ select public.set_parent_pin('9999') $q$, 'cannot change PIN without current PIN');
select pg_temp.fails($q$ select public.set_parent_pin('9999', '0000') $q$, 'cannot change PIN with wrong current PIN');
select pg_temp.ok(public.unlock_parent('0000') is null, 'wrong PIN does not unlock');
select pg_temp.ok(not public.is_parent_unlocked(), 'still locked after wrong PIN');
select pg_temp.ok(public.unlock_parent('1234') is not null, 'right PIN unlocks');

-- parent (unlocked) sets things up
insert into public.kids (id, parent_id, name) values ('cccccccc-0000-0000-0000-000000000001', auth.uid(), 'Emma');
insert into public.books (id, kid_id, parent_id, title) values ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', auth.uid(), 'Gruffalo');
insert into public.rewards (id, kid_id, parent_id, title, type, target_value)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', auth.uid(), 'Zoo', 'minutes', 60);
select public.lock_parent();
select pg_temp.ok(not public.is_parent_unlocked(), 'lock_parent locks');

-- ---------------------------------------------------------------- kid mode attacks
insert into public.reading_sessions (id, kid_id, parent_id, book_title, recorded_seconds, active_speech_seconds, credited_minutes, review_status, bonus_stars, transcript)
values ('ffffffff-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', auth.uid(), 'Gruffalo', 600, 300, 999, 'approved', 3, 'fake');
select pg_temp.ok((select review_status = 'pending' and credited_minutes = 0 and bonus_stars = 0 and transcript is null
                   from public.reading_sessions where id = 'ffffffff-0000-0000-0000-000000000001'),
                  'kid-created session is forced to pending with no credit');

select pg_temp.ok(pg_temp.affected($q$ update public.reading_sessions set credited_minutes = 10, review_status = 'approved' $q$) = 0, 'kid cannot approve sessions');
select pg_temp.ok(pg_temp.affected($q$ delete from public.reading_sessions $q$) = 0, 'kid cannot delete sessions');
select pg_temp.ok(pg_temp.affected($q$ delete from public.books $q$) = 0, 'kid cannot delete books');
select pg_temp.ok(pg_temp.affected($q$ delete from public.rewards $q$) = 0, 'kid cannot delete rewards');
select pg_temp.ok(pg_temp.affected($q$ delete from public.kids $q$) = 0, 'kid cannot delete profiles');
select pg_temp.ok(pg_temp.affected($q$ update public.kids set daily_goal_minutes = 1 $q$) = 0, 'kid cannot edit kid profile');
select pg_temp.fails($q$ update public.books set title = 'Hacked' $q$, 'kid cannot rename books');
select pg_temp.ok(pg_temp.affected($q$ update public.books set status = 'finished' $q$) = 1, 'kid CAN finish a book');
select pg_temp.fails($q$ update public.books set status = 'reading' $q$, 'kid cannot un-finish a book');
select pg_temp.fails($q$ update public.rewards set target_value = 1 $q$, 'kid cannot lower reward target');
select pg_temp.ok(pg_temp.affected($q$ update public.rewards set status = 'claimed' $q$) = 1, 'kid CAN claim a reward');
select pg_temp.fails($q$ update public.rewards set status = 'fulfilled' $q$, 'kid cannot mark reward fulfilled');
select pg_temp.fails($q$ insert into public.rewards (kid_id, parent_id, title, type, target_value) values ('cccccccc-0000-0000-0000-000000000001', auth.uid(), 'Free', 'books', 1) $q$, 'kid cannot create rewards');
select pg_temp.fails($q$ update public.profiles set approval_mode = 'strict' $q$, 'kid cannot change approval mode');
select pg_temp.ok(pg_temp.affected($q$ update public.profiles set language = 'da' $q$) = 1, 'language can change without unlock');
select public.cache_kid_stats('cccccccc-0000-0000-0000-000000000001', 120, 2, 1, 1);
select pg_temp.ok((select xp = 120 from public.kids), 'kid mode can refresh cached stats via RPC');
select public.set_kid_theme('cccccccc-0000-0000-0000-000000000001', 'girl');
select pg_temp.ok((select theme = 'girl' from public.kids), 'kid can switch own theme via RPC while locked');
select pg_temp.fails($q$ select public.set_kid_theme('cccccccc-0000-0000-0000-000000000001', 'hacker') $q$, 'invalid theme rejected');
select pg_temp.ok(pg_temp.affected($q$ update public.kids set theme = 'boy' $q$) = 0, 'direct kid-row edits still need the PIN');

-- storage
insert into storage.objects (bucket_id, name) values ('reading-audio', 'aaaaaaaa-0000-0000-0000-000000000001/cccccccc-0000-0000-0000-000000000001/ffffffff-0000-0000-0000-000000000001.webm');
select pg_temp.fails($q$ insert into storage.objects (bucket_id, name) values ('reading-audio', 'bbbbbbbb-0000-0000-0000-000000000002/x/y.webm') $q$, 'cannot upload into another parent''s folder');
select pg_temp.ok((select count(*) from storage.objects) = 0, 'kid cannot read audio objects (no signed URLs) while locked');
select pg_temp.ok(pg_temp.affected($q$ delete from storage.objects $q$) = 0, 'kid cannot delete audio');

-- ---------------------------------------------------------------- unlocked parent
select pg_temp.ok(public.unlock_parent('1234') is not null, 'unlock again');
select pg_temp.ok((select count(*) from storage.objects) = 1, 'unlocked parent can read own audio');
update public.reading_sessions set credited_minutes = 500, review_status = 'adjusted', parent_note = 'Great!', bonus_stars = 2, reviewed_at = now();
select pg_temp.ok((select credited_minutes = 10 and review_status = 'adjusted' from public.reading_sessions), 'review saved; credit clamped to recorded time');
select pg_temp.fails($q$ update public.reading_sessions set recorded_seconds = 9999 $q$, 'recorded time is immutable even for parents');
select pg_temp.fails($q$ update public.reading_sessions set transcript = 'edited' $q$, 'transcript is immutable for clients');
select pg_temp.ok(pg_temp.affected($q$ update public.rewards set status = 'fulfilled', fulfilled_at = now() $q$) = 1, 'parent can fulfil reward');

-- ---------------------------------------------------------------- tenant isolation
set request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select pg_temp.ok((select count(*) from public.kids) = 0 and (select count(*) from public.reading_sessions) = 0, 'parent B sees none of parent A''s data');
select pg_temp.fails($q$ insert into public.reading_sessions (id, kid_id, parent_id, book_title) values (gen_random_uuid(), 'cccccccc-0000-0000-0000-000000000001', auth.uid(), 'x') $q$, 'parent B cannot log sessions for A''s kid');
select public.set_parent_pin('5555');
select pg_temp.ok(public.unlock_parent('1234') is null, 'A''s PIN does not unlock B');
select public.set_kid_theme('cccccccc-0000-0000-0000-000000000001', 'boy');
set request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select pg_temp.ok((select theme = 'girl' from public.kids), 'parent B cannot change A''s kid theme');
set request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select pg_temp.ok((select count(*) from storage.objects) = 0, 'B cannot read A''s audio even when unlocked');

-- ---------------------------------------------------------------- brute force lockout (B already has 1 wrong try above)
select public.unlock_parent('0000');
select public.unlock_parent('0001');
select public.unlock_parent('0002');
select public.unlock_parent('0003');
select pg_temp.fails($q$ select public.unlock_parent('5555') $q$, '5 wrong PINs → temporary lockout (even with right PIN)');

-- ---------------------------------------------------------------- service role (Edge Function)
reset role;
set role service_role;
set request.jwt.claims = '{"role":"service_role"}';
update public.reading_sessions set transcript = 'real transcript', transcribed_at = now();
select pg_temp.ok((select transcript = 'real transcript' from public.reading_sessions), 'service role (Edge Function) can write transcripts');

reset role;
\echo ALL SECURITY TESTS PASSED
