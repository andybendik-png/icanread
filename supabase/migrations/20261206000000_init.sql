-- ============================================================================
-- LæseHelt / ReadQuest — schema, RLS, guards, parent PIN unlock, storage policies
-- ============================================================================
-- Security model
--   * One Supabase auth user = one parent account. Kids use the parent's device/session.
--   * "Kid mode" is the default. Parent-only actions (deletes, reviews, settings, kid edits,
--     audio playback) require a PARENT UNLOCK: a short server-side window opened by
--     unlock_parent(pin), which checks the bcrypt PIN hash inside Postgres.
--   * RLS policies + guard triggers enforce this in the database, so a kid poking at the
--     API from devtools still cannot delete, approve or listen to anything.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  language text not null default 'en' check (language in ('en', 'da')),
  pin_hash text,
  has_pin boolean generated always as (pin_hash is not null) stored,
  approval_mode text not null default 'provisional' check (approval_mode in ('provisional', 'strict')),
  audio_retention_days int check (audio_retention_days is null or audio_retention_days between 1 and 3650),
  created_at timestamptz not null default now()
);

create table public.parent_unlocks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  unlocked_until timestamptz,
  failed_attempts int not null default 0,
  locked_out_until timestamptz
);

create table public.kids (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  avatar_config jsonb not null default '{"color":"#58cc02","accent":"#d7ffb8","shape":"blob"}',
  language text not null default 'en' check (language in ('en', 'da')),
  daily_goal_minutes int not null default 15 check (daily_goal_minutes between 1 and 600),
  -- cached from the client-side deterministic ledger; never the source of truth
  xp int not null default 0,
  level int not null default 1,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  created_at timestamptz not null default now()
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  status text not null default 'reading' check (status in ('reading', 'finished')),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.reading_sessions (
  id uuid primary key,                       -- generated on device (idempotent offline uploads)
  kid_id uuid not null references public.kids (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete set null,
  book_title text not null default '',
  audio_storage_path text,
  audio_mime text,
  recorded_seconds int not null default 0 check (recorded_seconds between 0 and 86400),
  active_speech_seconds int not null default 0 check (active_speech_seconds >= 0),
  silence_segments jsonb not null default '[]',
  waveform jsonb not null default '[]',
  credited_minutes int not null default 0 check (credited_minutes >= 0),
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'adjusted')),
  parent_note text check (parent_note is null or char_length(parent_note) <= 200),
  bonus_stars int not null default 0 check (bonus_stars between 0 and 3),
  transcript text,
  transcript_segments jsonb,
  word_count int,
  xp_awarded int not null default 0,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  transcribed_at timestamptz,
  email_sent_at timestamptz,
  audio_pruned_at timestamptz,
  check (active_speech_seconds <= recorded_seconds)
);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '',
  type text not null check (type in ('books', 'minutes', 'streak')),
  target_value int not null check (target_value > 0),
  min_daily_minutes int check (min_daily_minutes is null or min_daily_minutes > 0),
  status text not null default 'active' check (status in ('active', 'unlocked', 'claimed', 'fulfilled')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  fulfilled_at timestamptz
);

create index on public.kids (parent_id);
create index on public.books (kid_id);
create index on public.reading_sessions (parent_id, created_at desc);
create index on public.reading_sessions (kid_id, created_at desc);
create index on public.reading_sessions (parent_id) where review_status = 'pending';
create index on public.rewards (kid_id);

-- ---------------------------------------------------------------- helpers
create or replace function public.is_service_role() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role' or current_user in ('postgres', 'service_role', 'supabase_admin')
$$;

create or replace function public.is_parent_unlocked() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.parent_unlocks
    where user_id = auth.uid() and unlocked_until > now()
  )
$$;

-- Ownership check used by policies: the kid must belong to the caller.
create or replace function public.owns_kid(k uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.kids where id = k and parent_id = auth.uid())
$$;

-- ---------------------------------------------------------------- new user → profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- PIN RPCs
create or replace function public.set_parent_pin(new_pin text, current_pin text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare existing text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if new_pin !~ '^\d{4}$' then raise exception 'invalid_pin'; end if;
  select pin_hash into existing from public.profiles where id = auth.uid();
  if existing is not null and (current_pin is null or crypt(current_pin, existing) <> existing) then
    raise exception 'wrong_pin';
  end if;
  update public.profiles set pin_hash = crypt(new_pin, gen_salt('bf', 10)) where id = auth.uid();
end $$;

-- Returns the unlock expiry on success, null on a wrong PIN. 5 wrong tries → 5 minute lockout.
create or replace function public.unlock_parent(pin text) returns timestamptz
language plpgsql security definer set search_path = public, extensions as $$
declare h text; u public.parent_unlocks; until_ts timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.parent_unlocks (user_id) values (auth.uid()) on conflict do nothing;
  select * into u from public.parent_unlocks where user_id = auth.uid() for update;
  if u.locked_out_until is not null and u.locked_out_until > now() then
    raise exception 'too_many_attempts';
  end if;
  select pin_hash into h from public.profiles where id = auth.uid();
  if h is null or crypt(pin, h) <> h then
    update public.parent_unlocks
      set failed_attempts = failed_attempts + 1,
          locked_out_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' else null end
      where user_id = auth.uid();
    return null;
  end if;
  until_ts := now() + interval '15 minutes';
  update public.parent_unlocks set unlocked_until = until_ts, failed_attempts = 0, locked_out_until = null where user_id = auth.uid();
  return until_ts;
end $$;

create or replace function public.lock_parent() returns void
language sql security definer set search_path = public as $$
  update public.parent_unlocks set unlocked_until = null where user_id = auth.uid();
$$;

-- Kids' dashboards keep the cached stat columns fresh without needing an unlock.
create or replace function public.cache_kid_stats(kid uuid, p_xp int, p_level int, p_current int, p_longest int) returns void
language sql security definer set search_path = public as $$
  update public.kids set xp = greatest(0, p_xp), level = least(20, greatest(1, p_level)),
    current_streak = greatest(0, p_current), longest_streak = greatest(0, p_longest)
  where id = kid and parent_id = auth.uid();
$$;

revoke all on function public.set_parent_pin(text, text), public.unlock_parent(text), public.lock_parent(), public.cache_kid_stats(uuid, int, int, int, int) from public, anon;
grant execute on function public.set_parent_pin(text, text), public.unlock_parent(text), public.lock_parent(), public.cache_kid_stats(uuid, int, int, int, int) to authenticated;

-- ---------------------------------------------------------------- guard triggers
-- reading_sessions: inserts always start pending with server-owned review fields.
create or replace function public.guard_session_insert() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() then return new; end if;
  new.review_status := 'pending';
  new.credited_minutes := 0;
  new.parent_note := null;
  new.bonus_stars := 0;
  new.reviewed_at := null;
  new.transcript := null;
  new.transcript_segments := null;
  new.word_count := null;
  new.transcribed_at := null;
  new.email_sent_at := null;
  new.xp_awarded := 0;
  if new.created_at > now() + interval '5 minutes' then new.created_at := now(); end if;
  return new;
end $$;
create trigger guard_session_insert before insert on public.reading_sessions
for each row execute function public.guard_session_insert();

-- reading_sessions: only a parent (unlocked) may review; nobody but the service role may touch
-- transcripts or measured durations after the fact.
create or replace function public.guard_session_update() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() then return new; end if;
  if not public.is_parent_unlocked() then raise exception 'parent_locked' using errcode = '42501'; end if;
  if new.recorded_seconds <> old.recorded_seconds or new.active_speech_seconds <> old.active_speech_seconds
     or new.transcript is distinct from old.transcript or new.kid_id <> old.kid_id or new.created_at <> old.created_at then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  if new.credited_minutes > ceil(new.recorded_seconds / 60.0) then
    new.credited_minutes := ceil(new.recorded_seconds / 60.0);
  end if;
  return new;
end $$;
create trigger guard_session_update before update on public.reading_sessions
for each row execute function public.guard_session_update();

-- books: in kid mode the only allowed change is reading → finished.
create or replace function public.guard_book_update() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() or public.is_parent_unlocked() then return new; end if;
  if new.title <> old.title or new.kid_id <> old.kid_id or new.started_at <> old.started_at
     or not (old.status = 'reading' and new.status = 'finished') then
    raise exception 'parent_locked' using errcode = '42501';
  end if;
  new.finished_at := now();
  return new;
end $$;
create trigger guard_book_update before update on public.books
for each row execute function public.guard_book_update();

-- rewards: in kid mode the only allowed change is claiming (active/unlocked → claimed).
create or replace function public.guard_reward_update() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() or public.is_parent_unlocked() then return new; end if;
  if new.title <> old.title or new.type <> old.type or new.target_value <> old.target_value
     or new.min_daily_minutes is distinct from old.min_daily_minutes or new.kid_id <> old.kid_id
     or not (old.status in ('active', 'unlocked') and new.status = 'claimed') then
    raise exception 'parent_locked' using errcode = '42501';
  end if;
  new.claimed_at := now();
  return new;
end $$;
create trigger guard_reward_update before update on public.rewards
for each row execute function public.guard_reward_update();

-- profiles: language is free (onboarding / kid can't hurt anything), the rest needs an unlock.
create or replace function public.guard_profile_update() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() or public.is_parent_unlocked() then return new; end if;
  if new.approval_mode <> old.approval_mode or new.audio_retention_days is distinct from old.audio_retention_days then
    raise exception 'parent_locked' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.parent_unlocks enable row level security;
alter table public.kids enable row level security;
alter table public.books enable row level security;
alter table public.reading_sessions enable row level security;
alter table public.rewards enable row level security;

-- profiles: pin_hash is never readable or writable by clients (column grants).
revoke all on public.profiles from anon, authenticated;
grant select (id, email, language, approval_mode, audio_retention_days, created_at, has_pin) on public.profiles to authenticated;
grant update (language, approval_mode, audio_retention_days) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- parent_unlocks: only touched through security definer RPCs.
revoke all on public.parent_unlocks from anon, authenticated;

-- kids: anyone on the account may read; create/edit/delete only when unlocked.
create policy kids_select on public.kids for select to authenticated using (parent_id = auth.uid());
create policy kids_insert on public.kids for insert to authenticated with check (parent_id = auth.uid() and public.is_parent_unlocked());
create policy kids_update on public.kids for update to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked()) with check (parent_id = auth.uid());
create policy kids_delete on public.kids for delete to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked());

-- books: kids may add & finish (guard trigger), never delete.
create policy books_select on public.books for select to authenticated using (parent_id = auth.uid());
create policy books_insert on public.books for insert to authenticated with check (parent_id = auth.uid() and public.owns_kid(kid_id));
create policy books_update on public.books for update to authenticated using (parent_id = auth.uid()) with check (parent_id = auth.uid());
create policy books_delete on public.books for delete to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked());

-- sessions: kids may create; review/update and delete only when unlocked (also guarded by trigger).
create policy sessions_select on public.reading_sessions for select to authenticated using (parent_id = auth.uid());
create policy sessions_insert on public.reading_sessions for insert to authenticated with check (parent_id = auth.uid() and public.owns_kid(kid_id));
create policy sessions_update on public.reading_sessions for update to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked()) with check (parent_id = auth.uid());
create policy sessions_delete on public.reading_sessions for delete to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked());

-- rewards: kids may only claim (guard trigger); create/delete when unlocked.
create policy rewards_select on public.rewards for select to authenticated using (parent_id = auth.uid());
create policy rewards_insert on public.rewards for insert to authenticated with check (parent_id = auth.uid() and public.owns_kid(kid_id) and public.is_parent_unlocked());
create policy rewards_update on public.rewards for update to authenticated using (parent_id = auth.uid()) with check (parent_id = auth.uid());
create policy rewards_delete on public.rewards for delete to authenticated using (parent_id = auth.uid() and public.is_parent_unlocked());

-- ---------------------------------------------------------------- storage (private audio bucket)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reading-audio', 'reading-audio', false, 52428800,
        array['audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/x-m4a', 'audio/mpeg'])
on conflict (id) do nothing;

-- Path layout: {parent_id}/{kid_id}/{session_id}.{ext}
-- Upload: always allowed into your own folder (kid mode records). No overwrite (no update policy).
create policy audio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reading-audio' and (storage.foldername(name))[1] = auth.uid()::text);
-- Read / signed URLs: parent only, and only while unlocked.
create policy audio_select on storage.objects for select to authenticated
  using (bucket_id = 'reading-audio' and (storage.foldername(name))[1] = auth.uid()::text and public.is_parent_unlocked());
-- Delete: parent only, while unlocked (manual delete + storage saver).
create policy audio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'reading-audio' and (storage.foldername(name))[1] = auth.uid()::text and public.is_parent_unlocked());
