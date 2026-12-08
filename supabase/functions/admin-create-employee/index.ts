import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type CreateEmployeeInput = {
  email: string;
  password: string;
  fullName: string;
  employeeCode: string;
  role: 'MANAGER' | 'EMPLOYEE';
  phone?: string;
  employmentType: 'FULL_TIME' | 'PART_TIME';
  startDate: string;
  branchId?: string | null;
  departmentId?: string | null;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function isInput(value: unknown): value is CreateEmployeeInput {
  if (!value || typeof value !== 'object') return false;
  const input = value as Record<string, unknown>;
  return typeof input.email === 'string'
    && typeof input.password === 'string'
    && typeof input.fullName === 'string'
    && typeof input.employeeCode === 'string'
    && (input.role === 'MANAGER' || input.role === 'EMPLOYEE')
    && (input.employmentType === 'FULL_TIME' || input.employmentType === 'PART_TIME')
    && typeof input.startDate === 'string';
}

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const supabaseUrl = Deno.env.get('SUPABASE_URL');
if (!serviceKey || !supabaseUrl) throw new Error('Missing server Supabase configuration.');

const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization');
  const token = authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Authentication required.' }, 401);

  const { data: callerData, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !callerData.user) return json({ error: 'Authentication required.' }, 401);
  const { data: callerProfile, error: profileError } = await admin
    .from('profiles').select('role').eq('id', callerData.user.id).single();
  if (profileError || callerProfile?.role !== 'ADMIN') return json({ error: 'ADMIN role required.' }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }
  if (!isInput(body)) return json({ error: 'Invalid employee input.' }, 400);

  const input = body;
  if (input.password.length < 12 || input.fullName.trim().length < 1 || input.fullName.trim().length > 120) {
    return json({ error: 'Password or full name does not meet validation rules.' }, 400);
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) return json({ error: 'Invalid email.' }, 400);
  if (!isValidIsoDate(input.startDate)) return json({ error: 'Invalid start date.' }, 400);
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(input.employeeCode.trim())) return json({ error: 'Invalid employee code.' }, 400);
  if (input.phone !== undefined && input.phone !== null && (typeof input.phone !== 'string' || (input.phone.trim().length > 0 && !/^[0-9+() .-]{7,32}$/.test(input.phone.trim())))) return json({ error: 'Invalid phone.' }, 400);
  if (input.branchId !== undefined && input.branchId !== null && (typeof input.branchId !== 'string' || !uuidPattern.test(input.branchId))) return json({ error: 'Invalid branch ID.' }, 400);

  if (input.departmentId != null && (typeof input.departmentId !== 'string' || !uuidPattern.test(input.departmentId))) {
    return json({ error: 'Invalid department ID.' }, 400);
  }

  const { data: duplicateCode } = await admin.from('employees')
    .select('user_id').ilike('employee_code', input.employeeCode.trim()).maybeSingle();
  if (duplicateCode) return json({ error: 'Employee code already exists.' }, 409);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName.trim() },
  });
  if (createError || !created.user) return json({ error: 'Could not create Authentication user.' }, createError?.status ?? 400);

  const userId = created.user.id;
  try {
    const { error: recordError } = await admin.rpc('admin_create_employee_record', {
      requested_caller_id: callerData.user.id,
      requested_user_id: userId,
      requested_full_name: input.fullName.trim(),
      requested_role: input.role,
      requested_employee_code: input.employeeCode.trim(),
      requested_phone: input.phone?.trim() || null,
      requested_employment_type: input.employmentType,
      requested_start_date: input.startDate,
      requested_branch_id: input.branchId || null,
      ...(input.departmentId ? { requested_department_id: input.departmentId } : {}),
    });
    if (recordError) throw recordError;
  } catch (failure) {
    // Auth and Postgres are separate systems; the RPC is atomic and this is
    // compensation for the newly created Auth user if it fails.
    const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
    if (cleanupError) return json({ error: 'Employee setup failed; manual cleanup of the newly created Authentication user is required.' }, 500);
    if (failure && typeof failure === 'object' && 'message' in failure && failure.message === 'DEPARTMENT_INACTIVE') {
      return json({ error: 'Bộ phận không còn hoạt động. Hãy chọn lại bộ phận.' }, 409);
    }
    return json({ error: 'Employee setup failed; the new Authentication user was rolled back.' }, 500);
  }

  return json({ userId });
});
