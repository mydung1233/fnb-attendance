const PATH = '/attendance-finalize';
const encoder = new TextEncoder();
const noStore = { 'Cache-Control': 'no-store' };
const reply = (status, code, headers = {}) => Response.json({ code }, {
  status, headers: { ...noStore, ...headers },
});

export function allowedIpv4(ip) {
  if (!/^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(ip ?? '') || ip.trim() !== ip) return false;
  const [a, b, c, d] = ip.split('.').map(Number);
  return [a, b, c, d].every(n => n <= 255) && a > 0 && a < 224 && a !== 10 && a !== 127
    && !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254)
    && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || (b === 0 && [0, 2].includes(c)) || (b === 88 && c === 99)))
    && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113);
}

const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async data => hex(await crypto.subtle.digest('SHA-256', data));

export async function signature(secret, body, authorization, ip, seconds, challenge) {
  const canonical = ['v1', 'POST', PATH, await digest(body), await digest(encoder.encode(authorization)),
    ip, seconds, challenge].join('\n');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(canonical)));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== PATH || url.search) return reply(404, 'not_found');
    // A Cloudflare-managed workers.dev hostname cannot enforce our zone WAF rule.
    if (!env.ATTENDANCE_ZONE_HOST || url.hostname.endsWith('.workers.dev') || url.hostname !== env.ATTENDANCE_ZONE_HOST
      || !/^[0-9a-f]{64}$/.test(env.ATTENDANCE_SIGNING_KEY ?? '')) return reply(503, 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED');
    const origin = request.headers.get('Origin');
    const headers = origin && env.WEB_ORIGINS?.split(/\s+/).includes(origin)
      ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (origin && !headers['Access-Control-Allow-Origin']) return reply(403, 'origin_forbidden');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
      ...headers, ...noStore, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Attendance-Challenge',
    } });
    if (request.method !== 'POST') return reply(405, 'method_not_allowed', headers);
    const ip = request.headers.get('CF-Connecting-IP');
    if (request.headers.has('CF-Worker') || !allowedIpv4(ip)) return reply(403, 'source_ipv4_unavailable', headers);
    const auth = request.headers.get('Authorization') ?? '';
    const challenge = request.headers.get('X-Attendance-Challenge') ?? '';
    if (auth.length > 8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return reply(401, 'authentication_required', headers);
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(challenge) || request.headers.get('Content-Type') !== 'application/json') {
      return reply(400, 'invalid_request', headers);
    }
    try {
      const upstream = new URL(env.ATTENDANCE_TUNNEL_ORIGIN);
      if (upstream.origin !== env.ATTENDANCE_TUNNEL_ORIGIN || upstream.protocol !== 'https:' || upstream.port
          || !/^[a-z0-9-]+\.trycloudflare\.com$/.test(upstream.hostname)) return reply(503, 'origin_unavailable', headers);
      const reader = request.body?.getReader();
      const buffer = new Uint8Array(4096);
      let size = 0;
      let complete = true;
      const timer = setTimeout(() => { complete = false; void reader?.cancel().catch(() => {}); }, 5000);
      try {
        const deadline = Date.now() + 5000;
        if (reader) for (;;) {
          const { value, done } = await reader.read();
          if (Date.now() >= deadline) { complete = false; break; }
          if (done) break;
          if (size + value.length > buffer.length) { void reader.cancel(); return reply(413, 'request_too_large', headers); }
          buffer.set(value, size);
          size += value.length;
        }
      } finally { clearTimeout(timer); }
      if (!complete || !size) return reply(400, 'invalid_request', headers);
      const body = buffer.subarray(0, size);
      const seconds = String(Math.floor(Date.now() / 1000));
      const proof = await signature(env.ATTENDANCE_SIGNING_KEY, body, auth, ip, seconds, challenge);
      const response = await fetch(upstream.origin + PATH, { method: 'POST', redirect: 'error',
        signal: AbortSignal.timeout(10000), body, headers: {
          Authorization: auth, 'Content-Type': 'application/json', 'X-Attendance-Challenge': challenge,
          'X-Attendance-IP': ip, 'X-Attendance-Time': seconds, 'X-Attendance-Proof': proof,
        } });
      if (response.status === 503 && (await response.json()).detail?.code === 'ingress_preview_verified') {
        return reply(503, 'ingress_preview_verified', headers);
      }
      return reply(response.status === 401 ? 401 : 503, 'attendance_unavailable', headers);
    } catch {
      return reply(503, 'attendance_unavailable', headers);
    }
  },
};
