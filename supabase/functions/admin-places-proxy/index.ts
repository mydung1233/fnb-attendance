import { createClient } from '@supabase/supabase-js';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const supabaseUrl = Deno.env.get('SUPABASE_URL');
const geoapifyKey = Deno.env.get('GEOAPIFY_API_KEY');
if (!serviceKey || !supabaseUrl || !geoapifyKey) throw new Error('Missing server configuration.');
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const requestWindows = new Map<string, { startedAt: number; count: number }>();
const dailyRequests = { day: '', count: 0 };

type GeoapifyFeature = { properties?: { place_id?: string; formatted?: string; address_line1?: string; address_line2?: string; city?: string; state?: string; county?: string; lat?: number; lon?: number } };
type GeoapifyResponse = { features?: GeoapifyFeature[] };

function resetDailyCounter(now: Date) {
  const day = now.toISOString().slice(0, 10);
  if (dailyRequests.day !== day) { dailyRequests.day = day; dailyRequests.count = 0; }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Authentication required.' }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Authentication required.' }, 401);
  const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', userData.user.id).single();
  if (profileError || profile?.role !== 'ADMIN') return json({ error: 'ADMIN role required.' }, 403);

  const now = Date.now();
  const window = requestWindows.get(userData.user.id);
  if (!window || now - window.startedAt >= 1_000) requestWindows.set(userData.user.id, { startedAt: now, count: 1 });
  else if (window.count >= 5) return json({ error: 'Geoapify request rate limit exceeded. Please retry shortly.' }, 429);
  else window.count += 1;
  resetDailyCounter(new Date());
  if (dailyRequests.count >= 3_000) return json({ error: 'Daily address search limit reached. Please retry tomorrow.' }, 429);

  let input: { action?: string; input?: string; province?: string; latitude?: number; longitude?: number };
  try { input = await request.json() as typeof input; } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  if (input.action === 'reverse') {
    if (typeof input.latitude !== 'number' || typeof input.longitude !== 'number' || input.latitude < -90 || input.latitude > 90 || input.longitude < -180 || input.longitude > 180) return json({ error: 'Invalid coordinates.' }, 400);
    const reverseUrl = new URL('https://api.geoapify.com/v1/geocode/reverse');
    reverseUrl.searchParams.set('lat', String(input.latitude)); reverseUrl.searchParams.set('lon', String(input.longitude)); reverseUrl.searchParams.set('lang', 'vi'); reverseUrl.searchParams.set('limit', '1'); reverseUrl.searchParams.set('apiKey', geoapifyKey);
    dailyRequests.count += 1;
    let reverseResponse: Response;
    try { reverseResponse = await fetch(reverseUrl); } catch { return json({ error: 'Geoapify is unavailable.' }, 502); }
    if (reverseResponse.status === 429) return json({ error: 'Geoapify request rate limit exceeded. Please retry shortly.' }, 429);
    if (!reverseResponse.ok) return json({ error: 'Geoapify reverse geocoding failed.' }, reverseResponse.status >= 500 ? 502 : reverseResponse.status);
    const reversePayload = await reverseResponse.json() as GeoapifyResponse;
    const address = reversePayload.features?.[0]?.properties?.formatted;
    return typeof address === 'string' && address ? json({ address }) : json({ error: 'Address not found.' }, 404);
  }
  const province = input.province?.trim() ?? '';
  const text = [input.input?.trim() ?? '', province].filter(Boolean).join(', ');
  if (text.length < 3 || text.length > 200) return json({ suggestions: [] });

  const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
  url.searchParams.set('text', text);
  url.searchParams.set('filter', 'countrycode:vn');
  url.searchParams.set('lang', 'vi');
  url.searchParams.set('limit', '6');
  if (typeof input.latitude === 'number' && typeof input.longitude === 'number' && Number.isFinite(input.latitude) && Number.isFinite(input.longitude)) url.searchParams.set('bias', `proximity:${input.longitude},${input.latitude}`);
  url.searchParams.set('apiKey', geoapifyKey);
  dailyRequests.count += 1;
  let response: Response;
  try { response = await fetch(url); } catch { return json({ error: 'Geoapify is unavailable.' }, 502); }
  if (response.status === 429) return json({ error: 'Geoapify request rate limit exceeded. Please retry shortly.' }, 429);
  if (!response.ok) return json({ error: 'Geoapify address search failed.' }, response.status >= 500 ? 502 : response.status);
  const payload = await response.json() as GeoapifyResponse;
  const suggestions = (payload.features ?? []).flatMap((feature) => {
    const properties = feature.properties;
    if (!properties?.place_id || !properties.formatted || typeof properties.lat !== 'number' || typeof properties.lon !== 'number') return [];
    const area = [properties.address_line2, properties.city, properties.state ?? properties.county].filter(Boolean).join(', ');
    return [{ placeId: properties.place_id, primaryText: properties.address_line1 ?? properties.formatted, secondaryText: area || properties.formatted, address: properties.formatted, latitude: properties.lat, longitude: properties.lon }];
  });
  return json({ suggestions });
});
