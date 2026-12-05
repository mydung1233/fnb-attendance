-- Verify the dedicated native loopback listener independently before connecting.
\set ON_ERROR_STOP on
\if :{?phase4b4b_database}
  \if :{?phase4b4b_disposable}
  \else
    do $$ begin raise exception 'Explicit disposable authorization required'; end $$;
  \endif
\else
  do $$ begin raise exception 'Exact disposable database name required'; end $$;
\endif
select (:'phase4b4b_disposable' = 'YES'
  and :'phase4b4b_database' = current_database()
  and current_database() ~ '^phase4b4b_test_[a-z0-9_]+$'
  and inet_server_addr() = '127.0.0.1'::inet and inet_client_addr() = '127.0.0.1'::inet
  and current_setting('server_version_num')::integer between 170000 and 179999
  and current_user = session_user and current_user <> 'postgres'
  and exists (select 1 from pg_roles where oid = 10 and rolsuper and rolname = current_user)
  and exists (select 1 from pg_roles where rolname = 'postgres' and rolcreaterole and rolcanlogin and not rolsuper)
  and exists (select 1 from pg_database where datname = current_database()
    and datdba = (select oid from pg_roles where rolname = 'postgres')
    and shobj_description(oid, 'pg_database') = 'Phase 4B.4B disposable native PostgreSQL 17 fixture only')
) is true as ownership_target_ok
\gset
\if :ownership_target_ok
\else
  do $$ begin raise exception 'NOT RUN: unauthorized PostgreSQL 17 disposable target'; end $$;
\endif
