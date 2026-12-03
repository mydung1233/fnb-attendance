\set ON_ERROR_STOP on
\if :{?phase4a_disposable}
  \if :{?phase4a_database}
  \else
    do $$ begin raise exception 'NOT RUN: phase4a_database owner confirmation required'; end $$;
  \endif
\else
  do $$ begin raise exception 'NOT RUN: phase4a_disposable authorization required'; end $$;
\endif
select (:'phase4a_disposable' = 'YES' and :'phase4a_database' = current_database()
  and current_database() ~ '^phase4a_test_[a-z0-9_]+$'
  and inet_server_addr() = '127.0.0.1'::inet and inet_client_addr() = '127.0.0.1'::inet
  and current_setting('server_version_num')::integer between 150000 and 159999
  and exists (select 1 from pg_database where datname = current_database()
    and pg_get_userbyid(datdba) = current_user
    and shobj_description(oid, 'pg_database') = 'Phase 4A disposable native PostgreSQL fixture only')
  ) is true as phase4a_target_ok
\gset
\if :phase4a_target_ok
\else
  do $$ begin raise exception 'NOT RUN: target is not an authorized dedicated local PostgreSQL 15 database'; end $$;
\endif
