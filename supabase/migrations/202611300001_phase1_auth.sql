create type public.app_role as enum ('ADMIN', 'MANAGER', 'EMPLOYEE');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role public.app_role not null default 'EMPLOYEE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Application identity and role for each authenticated user.';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = required_role);
$$;

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon;
grant select on table public.profiles to authenticated;
grant update (full_name, updated_at) on table public.profiles to authenticated;
revoke all on function public.has_role(public.app_role) from public;
grant execute on function public.has_role(public.app_role) to authenticated;

create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid());

create policy "Admins can read all profiles"
  on public.profiles for select to authenticated
  using (public.has_role('ADMIN'));

create policy "Admins can update all profiles"
  on public.profiles for update to authenticated
  using (public.has_role('ADMIN'))
  with check (public.has_role('ADMIN'));

create policy "Users can update their own name"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());
