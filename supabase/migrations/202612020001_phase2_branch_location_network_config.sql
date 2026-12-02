-- Phase 2 branch location/network configuration.
-- Local preparation only. Do not apply without explicit owner approval.

alter table public.branches
  add column if not exists wifi_public_ipv4 inet,
  add column if not exists wifi_verification_enabled boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'branches_wifi_public_ipv4_valid'
      and conrelid = 'public.branches'::regclass
  ) then
    alter table public.branches
      add constraint branches_wifi_public_ipv4_valid check (
        wifi_public_ipv4 is null
        or (
          family(wifi_public_ipv4) = 4
          and masklen(wifi_public_ipv4) = 32
          and not (wifi_public_ipv4 <<= inet '0.0.0.0/8')
          and not (wifi_public_ipv4 <<= inet '10.0.0.0/8')
          and not (wifi_public_ipv4 <<= inet '100.64.0.0/10')
          and not (wifi_public_ipv4 <<= inet '127.0.0.0/8')
          and not (wifi_public_ipv4 <<= inet '169.254.0.0/16')
          and not (wifi_public_ipv4 <<= inet '172.16.0.0/12')
          and not (wifi_public_ipv4 <<= inet '192.0.0.0/24')
          and not (wifi_public_ipv4 <<= inet '192.0.2.0/24')
          and not (wifi_public_ipv4 <<= inet '192.168.0.0/16')
          and not (wifi_public_ipv4 <<= inet '198.18.0.0/15')
          and not (wifi_public_ipv4 <<= inet '198.51.100.0/24')
          and not (wifi_public_ipv4 <<= inet '203.0.113.0/24')
          and not (wifi_public_ipv4 <<= inet '224.0.0.0/4')
          and not (wifi_public_ipv4 <<= inet '240.0.0.0/4')
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'branches_wifi_verification_requires_ipv4'
      and conrelid = 'public.branches'::regclass
  ) then
    alter table public.branches
      add constraint branches_wifi_verification_requires_ipv4 check (
        wifi_verification_enabled = false or wifi_public_ipv4 is not null
      );
  end if;
end;
$$;

comment on column public.branches.wifi_public_ipv4 is
  'Optional public IPv4 observed by the branch administrator; not a device identity proof.';
comment on column public.branches.wifi_verification_enabled is
  'Enables a later attendance-time network check; backend must observe source IP from trusted infrastructure.';
