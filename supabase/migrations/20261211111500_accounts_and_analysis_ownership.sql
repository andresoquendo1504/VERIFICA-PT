alter table public.analysis_records
  alter column visitor_id drop not null;

alter table public.analysis_records
  add column if not exists user_id uuid references auth.users (id) on delete cascade;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'analysis_records_single_owner_check'
      and conrelid = 'public.analysis_records'::regclass
  ) then
    alter table public.analysis_records
      add constraint analysis_records_single_owner_check
      check ((visitor_id is not null) <> (user_id is not null));
  end if;
end
$$;

create index if not exists analysis_records_user_created_idx
  on public.analysis_records (user_id, created_at desc);

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_name text;
  safe_name text;
begin
  requested_name := nullif(trim(new.raw_user_meta_data ->> 'display_name'), '');
  if requested_name is null or char_length(requested_name) < 2 then
    requested_name := nullif(split_part(coalesce(new.email, ''), '@', 1), '');
  end if;
  if requested_name is null or char_length(requested_name) < 2 then
    requested_name := 'Utilizador';
  end if;
  safe_name := left(requested_name, 80);

  insert into public.profiles (id, display_name, role)
  values (new.id, safe_name, 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;

drop trigger if exists create_profile_after_auth_user on auth.users;
create trigger create_profile_after_auth_user
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, display_name, role)
select
  users.id,
  left(
    case
      when char_length(trim(coalesce(users.raw_user_meta_data ->> 'display_name', ''))) >= 2
        then trim(users.raw_user_meta_data ->> 'display_name')
      when char_length(split_part(coalesce(users.email, ''), '@', 1)) >= 2
        then split_part(users.email, '@', 1)
      else 'Utilizador'
    end,
    80
  ),
  'user'
from auth.users as users
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.analysis_records enable row level security;
revoke all on public.profiles, public.analysis_records from anon, authenticated;
grant all on public.profiles, public.analysis_records to service_role;
