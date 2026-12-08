import { createClient } from '@supabase/supabase-js';
import { evaluateGps } from '../_shared/attendanceGps.ts';
import { compareBranchIpv4, previewBranchIpv4 } from '../_shared/attendanceIpv4.ts';
import { parseVerificationInput } from './verification.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
});

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const token = request.headers.get('Authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!token) return json({ error: 'AUTH_REQUIRED' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) return json({ error: 'VERIFICATION_UNAVAILABLE' }, 503);
  const client = createClient(url, key, {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: user, error: authError } = await client.auth.getUser(token);
  if (authError || !user.user) return json({ error: 'AUTH_REQUIRED' }, 401);

  const body = await request.json().catch(() => null);
  const mvp = body?.mode === 'LIMITED_ASSURANCE_MVP';
  const input = parseVerificationInput(mvp ? { scheduleId: body.scheduleId, sample: body.sample } : body);
  if (!input) return json({ error: 'INVALID_SAMPLE_REQUEST' }, 400);
  const uid = user.user.id;
  const [profile, employee, schedule] = await Promise.all([
    client.from('profiles').select('role').eq('id', uid).maybeSingle(),
    client.from('employees').select('is_active').eq('user_id', uid).maybeSingle(),
    client.from('work_schedules').select('branch_id').eq('id', input.scheduleId)
      .eq('employee_id', uid).eq('status', 'SCHEDULED').maybeSingle(),
  ]);
  if (profile.error || employee.error || schedule.error) return json({ error: 'VERIFICATION_UNAVAILABLE' }, 503);
  if (!['EMPLOYEE', 'MANAGER'].includes(profile.data?.role) || !employee.data?.is_active || !schedule.data) {
    return json({ error: 'SCHEDULE_UNAVAILABLE' }, 403);
  }

  const branch = await client.from('branches')
    .select('latitude,longitude,attendance_radius_m,wifi_verification_enabled,wifi_public_ipv4')
    .eq('id', schedule.data.branch_id).eq('is_active', true).maybeSingle();
  if (branch.error) return json({ error: 'VERIFICATION_UNAVAILABLE' }, 503);
  if (!branch.data) return json({ error: 'BRANCH_UNAVAILABLE' }, 403);

  const configuredIp = branch.data.wifi_verification_enabled ? branch.data.wifi_public_ipv4 : null;
  return json({
    gps: evaluateGps(input.sample, branch.data, branch.data.attendance_radius_m, Date.now()),
    ipv4: mvp ? compareBranchIpv4(configuredIp, typeof body.reportedIpv4 === 'string' ? body.reportedIpv4 : '')
      : previewBranchIpv4(configuredIp),
    ...(mvp ? { ipv4EvidenceSource: 'CLIENT_REPORTED' } : {}),
  });
});
