import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders } });
const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const geoapifyKey = Deno.env.get('GEOAPIFY_API_KEY');
const tileTokenSecret = Deno.env.get('TILE_TOKEN_SECRET');
if (!supabaseUrl || !serviceRoleKey || !geoapifyKey || !tileTokenSecret) throw new Error('Missing tile proxy secrets.');

const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
const allowedStyles = new Set(['osm-bright-smooth']);
const maxZoom = 19;
const requestWindow = new Map<string, { startedAt: number; count: number }>();
let dailyStartedAt = new Date().toISOString().slice(0, 10);
let dailyCount = 0;

function bearerToken(request: Request) { return request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null; }
function base64Url(value: Uint8Array) { let binary = ''; for (const byte of value) binary += String.fromCharCode(byte); return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''); }
function fromBase64Url(value: string) { const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((value.length + 3) % 4); return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0)); }
function signingKey() { return crypto.subtle.importKey('raw', new TextEncoder().encode(tileTokenSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
async function issueTicket(userId: string, scope: string) { const payload = base64Url(new TextEncoder().encode(JSON.stringify({ sub: userId, scope, exp: Math.floor(Date.now() / 1000) + 300 }))); const signature = await crypto.subtle.sign('HMAC', await signingKey(), new TextEncoder().encode(payload)); return `${payload}.${base64Url(new Uint8Array(signature))}`; }
async function verifyTicket(value: string, scope: string) {
  try {
    const [payload, signature] = value.split('.'); if (!payload || !signature) return false;
    if (!await crypto.subtle.verify('HMAC', await signingKey(), fromBase64Url(signature), new TextEncoder().encode(payload))) return false;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as { scope?: string; exp?: number };
    return claims.scope === scope && typeof claims.exp === 'number' && claims.exp > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
async function authorizeBranch(request: Request, branchId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(branchId)) return null;
  const token = bearerToken(request); if (!token) return null;
  const { data: userData } = await admin.auth.getUser(token); const user = userData.user; if (!user) return null;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (!profile || !['ADMIN', 'MANAGER'].includes(profile.role)) return null;
  const { data: branch } = await admin.from('branches').select('id').eq('id', branchId).maybeSingle(); if (!branch) return null;
  if (profile.role === 'MANAGER') { const { data: assignment } = await admin.from('branch_assignments').select('id').eq('user_id', user.id).eq('branch_id', branchId).is('ended_at', null).maybeSingle(); if (!assignment) return null; }
  return user.id;
}
async function authorizeCreateBranch(request: Request) {
  const token = bearerToken(request); if (!token) return null;
  const { data: userData } = await admin.auth.getUser(token); const user = userData.user; if (!user) return null;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return profile?.role === 'ADMIN' ? user.id : null;
}
function allowRequest(userId: string) {
  const today = new Date().toISOString().slice(0, 10); if (today !== dailyStartedAt) { dailyStartedAt = today; dailyCount = 0; }
  if (dailyCount >= 3000) return false;
  const now = Date.now(); const current = requestWindow.get(userId);
  if (!current || now - current.startedAt >= 1000) requestWindow.set(userId, { startedAt: now, count: 1 }); else if (current.count >= 5) return false; else current.count += 1;
  dailyCount += 1; return true;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method === 'POST') {
    try {
      const body = await request.json() as { action?: string; branchId?: string };
      if (body.action === 'create-branch-tile-ticket') {
        const userId = await authorizeCreateBranch(request); if (!userId) return json({ error: 'Unauthorized.' }, 401);
        return json({ tileUrl: `${supabaseUrl}/functions/v1/admin-map-tiles/{z}/{x}/{y}.png?scope=create-branch&ticket=${encodeURIComponent(await issueTicket(userId, 'create-branch'))}`, expiresIn: 300 });
      }
      if (body.action !== 'tile-ticket' || !body.branchId) return json({ error: 'Invalid tile ticket request.' }, 400);
      const userId = await authorizeBranch(request, body.branchId); if (!userId) return json({ error: 'Unauthorized.' }, 401);
      return json({ tileUrl: `${supabaseUrl}/functions/v1/admin-map-tiles/{z}/{x}/{y}.png?branch_id=${encodeURIComponent(body.branchId)}&scope=branch&ticket=${encodeURIComponent(await issueTicket(userId, `branch:${body.branchId}`))}`, expiresIn: 300 });
    } catch { return json({ error: 'Invalid request.' }, 400); }
  }
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const url = new URL(request.url); const branchId = url.searchParams.get('branch_id'); const scope = url.searchParams.get('scope'); const ticket = url.searchParams.get('ticket'); const style = url.searchParams.get('style') ?? 'osm-bright-smooth';
  const expectedScope = scope === 'create-branch' && !branchId ? 'create-branch' : branchId && scope === 'branch' ? `branch:${branchId}` : null;
  if (!expectedScope || !ticket || !allowedStyles.has(style) || !await verifyTicket(ticket, expectedScope)) return json({ error: 'Invalid or expired tile ticket.' }, 401);
  const match = url.pathname.match(/\/admin-map-tiles\/(\d+)\/(\d+)\/(\d+)\.png$/); if (!match) return json({ error: 'Invalid tile path.' }, 400);
  const [, zText, xText, yText] = match; const z = Number(zText); const x = Number(xText); const y = Number(yText); const tileCount = 2 ** z;
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 0 || z > maxZoom || x < 0 || y < 0 || x >= tileCount || y >= tileCount) return json({ error: 'Invalid tile coordinates.' }, 400);
  if (!allowRequest(expectedScope)) return json({ error: 'Tile quota exceeded.' }, 429, { 'Retry-After': '1', 'X-RateLimit-Source': 'edge-function' });
  const tileUrl = new URL(`https://maps.geoapify.com/v1/tile/${style}/${z}/${x}/${y}.png`); tileUrl.searchParams.set('apiKey', geoapifyKey);
  try { const response = await fetch(tileUrl); if (!response.ok) { if (response.status === 429) return json({ error: 'Geoapify tile quota exceeded.' }, 429, { 'Retry-After': response.headers.get('Retry-After') ?? '1', 'X-RateLimit-Source': 'geoapify' }); return json({ error: 'Geoapify tile unavailable.' }, 502, { 'X-Upstream-Status': String(response.status) }); } return new Response(await response.arrayBuffer(), { status: 200, headers: { ...corsHeaders, 'Content-Type': response.headers.get('Content-Type')?.startsWith('image/') ? response.headers.get('Content-Type')! : 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800', 'X-Content-Type-Options': 'nosniff' } }); } catch { return json({ error: 'Geoapify tile unavailable.' }, 502); }
});
