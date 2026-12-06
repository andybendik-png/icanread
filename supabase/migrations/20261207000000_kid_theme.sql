-- Per-kid visual theme: boy = Cyber Forge, girl = Starlight Realm, explorer = Emerald Quest.
alter table public.kids
  add column if not exists theme text not null default 'explorer'
  check (theme in ('boy', 'girl', 'explorer'));

-- Cosmetic only: kids may switch their own theme without a parent unlock.
-- Everything else on `kids` still requires the PIN (RLS policy kids_update).
create or replace function public.set_kid_theme(kid uuid, p_theme text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_theme not in ('boy', 'girl', 'explorer') then raise exception 'invalid_theme'; end if;
  update public.kids set theme = p_theme where id = kid and parent_id = auth.uid();
end $$;

revoke all on function public.set_kid_theme(uuid, text) from public, anon;
grant execute on function public.set_kid_theme(uuid, text) to authenticated;
