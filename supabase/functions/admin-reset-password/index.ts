import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    ...corsHeaders,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  },
});

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ResetPasswordInput = {
  userId: string;
  newPassword: string;
};

function isInput(value: unknown): value is ResetPasswordInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  return typeof input.userId === 'string' && typeof input.newPassword === 'string';
}

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const supabaseUrl = Deno.env.get('SUPABASE_URL');
if (!serviceKey || !supabaseUrl) throw new Error('Missing server Supabase configuration.');

const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization');
  const token = authorization?.match(/^Bearer\s+([^\s,]+)$/i)?.[1];
  if (!token) return json({ error: 'Cần đăng nhập lại để thực hiện thao tác này.' }, 401);

  const { data: callerData, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !callerData.user) {
    return json({ error: 'Cần đăng nhập lại để thực hiện thao tác này.' }, 401);
  }

  const { data: callerProfile, error: profileError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', callerData.user.id)
    .single();
  if (profileError || callerProfile?.role !== 'ADMIN') {
    return json({ error: 'Chỉ quản trị viên (ADMIN) mới có quyền đặt lại mật khẩu.' }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }
  if (!isInput(body)) return json({ error: 'Thiếu thông tin tài khoản hoặc mật khẩu mới.' }, 400);

  const userId = body.userId.trim();
  const { newPassword } = body;
  if (!uuidPattern.test(userId)) {
    return json({ error: 'Mã tài khoản không hợp lệ.' }, 400);
  }
  if (userId === callerData.user.id) {
    return json({ error: 'Hãy dùng mục Tài khoản để tự đổi mật khẩu của bạn.' }, 400);
  }
  if (newPassword.length < 8 || newPassword.length > 128 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return json({ error: 'Mật khẩu mới phải từ 8 đến 128 ký tự, gồm cả chữ cái và chữ số.' }, 400);
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', userId)
    .maybeSingle();
  if (targetError) {
    return json({ error: 'Không thể kiểm tra tài khoản nhân viên.' }, 500);
  }
  if (!targetProfile) {
    return json({ error: 'Không tìm thấy tài khoản nhân viên.' }, 404);
  }
  if (targetProfile.role !== 'MANAGER' && targetProfile.role !== 'EMPLOYEE') {
    return json({ error: 'Chỉ được đặt lại mật khẩu cho Quản lý hoặc Nhân viên.' }, 403);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password: newPassword });
  if (updateError) {
    return json({ error: 'Không thể đặt lại mật khẩu. Vui lòng thử lại.' }, updateError.status ?? 400);
  }

  return json({ success: true, userId });
});
