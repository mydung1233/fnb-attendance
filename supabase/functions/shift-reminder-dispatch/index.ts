import { createClient } from 'npm:@supabase/supabase-js@2';

type Claimed = {
  id: string; token: string;
  payload: { id: string; uid: string; scheduleId: string; type: string; title: string; body: string; expires: number };
};
type Receipt = { id: string; ticket: string };
type ExpoResponse = { status?: 'ok' | 'error'; id?: string; details?: { error?: string } };

async function authorized(request: Request) {
  const secret = Deno.env.get('SHIFT_DISPATCH_SECRET');
  const supplied = request.headers.get('x-shift-dispatch-secret');
  if (!secret || !supplied) return false;
  const hash = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [expected, actual] = await Promise.all([hash(secret), hash(supplied)]);
  return expected.reduce((difference, byte, index) => difference | (byte ^ actual[index]), 0) === 0;
}

async function expo(path: 'send' | 'getReceipts', body: unknown) {
  const accessToken = Deno.env.get('EXPO_PUSH_ACCESS_TOKEN');
  return fetch('https://exp.host/--/api/v2/push/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!await authorized(request)) return new Response(null, { status: 401 });
  const serviceUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceUrl || !serviceKey) return new Response(null, { status: 503 });
  const db = createClient(serviceUrl, serviceKey, { auth: { persistSession: false } });
  async function result(id: string, status: string, ticket?: string) {
    const { error } = await db.rpc('shift_push_result', { p_id: id, p_result: status, p_ticket: ticket ?? null });
    if (error) throw error;
  }

  async function send(rows: Claimed[]) {
    const ready = rows.filter(row => row.payload.expires > Date.now());
    if (!ready.length) return;
    const response = await expo('send', ready.map(({ token, payload }) => ({
      to: token, title: payload.title, body: payload.body, channelId: 'shift-reminders',
      sound: 'default', expiration: Math.floor(payload.expires / 1000),
      data: { id: payload.id, uid: payload.uid, scheduleId: payload.scheduleId, type: payload.type, expires: payload.expires },
    })));
    if (!response.ok) {
      await Promise.all(ready.map(row => result(row.id, response.status === 429 ? 'retry' : 'failed')));
      return;
    }
    const tickets: ExpoResponse[] = (await response.json()).data ?? [];
    await Promise.all(ready.map((row, index) => {
      const ticket = tickets[index];
      const code = ticket?.details?.error;
      if (ticket?.status === 'ok' && ticket.id) return result(row.id, 'ticket', ticket.id);
      return result(row.id, code === 'DeviceNotRegistered' ? 'invalid' : code === 'MessageRateExceeded' ? 'retry' : 'failed');
    }));
  }

  async function receipts(rows: Receipt[]) {
    if (!rows.length) return;
    const response = await expo('getReceipts', { ids: rows.map(row => row.ticket) });
    if (!response.ok) return;
    const values: Record<string, ExpoResponse> = (await response.json()).data ?? {};
    await Promise.all(rows.map(row => {
      const value = values[row.ticket];
      return result(row.id, !value ? 'waiting' : value.status === 'ok' ? 'ok'
        : value.details?.error === 'DeviceNotRegistered' ? 'invalid' : 'failed');
    }));
  }

  try {
    const { data, error } = await db.rpc('shift_push_claim');
    if (error) throw error;
    await send(data as Claimed[]);
    const due = await db.rpc('shift_push_receipts');
    if (due.error) throw due.error;
    await receipts(due.data as Receipt[]);
    if (new Date().getUTCMinutes() === 0) {
      const pruned = await db.rpc('shift_push_prune');
      if (pruned.error) throw pruned.error;
    }
    return new Response(null, { status: 204 });
  } catch {
    // Avoid recording device tokens or authenticated request headers.
    console.error('Shift reminder dispatch failed');
    return new Response(null, { status: 502 });
  }
});
