-- Chạy bằng SQL Editor với quyền chủ DB. Không xuất tên hoặc số tiền.
begin transaction read only;

-- Mong đợi tất cả cột là true. Thiếu hàm sẽ báo lỗi regprocedure.
with f as (
  select 'private.pay_rows(uuid,date,integer,numeric,uuid)'::regprocedure as id
)
select not has_function_privilege('anon',id,'EXECUTE') as anon_blocked,
       not has_function_privilege('authenticated',id,'EXECUTE') as direct_access_blocked,
       position('running is null and row_id is not null' in pg_get_functiondef(id))>0 as empty_lines_filtered,
       has_function_privilege('authenticated','public.payroll_mine(date)','EXECUTE') as own_rpc_available,
       not has_function_privilege('anon','public.payroll_read(uuid,date)','EXECUTE') as anonymous_read_blocked
from f;

-- Chỉ kiểm tra snapshot có cấu trúc mới. Các cột lỗi phải bằng 0.
with slips as (
  select s from private.pay_runs r cross join lateral jsonb_array_elements(r.slips) s
  where s ? 'fallbackHourly'
)
select count(*) as checked_slips,
  count(*) filter(where s->'active' is distinct from '[]'::jsonb) as active_in_snapshot,
  count(*) filter(where exists (
    select from jsonb_array_elements(s->'lines') l where l->>'id' is null
  )) as empty_lines,
  count(*) filter(where (s->>'ot')::bigint is distinct from
    (select coalesce(sum((l->>'ot')::bigint),0) from jsonb_array_elements(s->'lines') l)
  ) as ot_mismatches
from slips;

rollback;
