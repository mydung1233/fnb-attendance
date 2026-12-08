import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { allowedIpv4, signature } from './worker.mjs';

const key = 'a'.repeat(64);
const fixture = 'e814010d858765c922d9c33430de954d4efbbe5ba3197438bb7a7085b2ec523f';

test('uses the same canonical signature as Python', async () => {
  assert.equal(await signature(key, new TextEncoder().encode('{}'), 'Bearer aaa.bbb.ccc',
    '8.8.4.4', '1796515200', 'b'.repeat(32)), fixture);
});

test('rejects unsupported IP families, multiple values, and special-use IPv4', () => {
  assert.equal(allowedIpv4('8.8.4.4'), true);
  for (const value of ['8.8.4.4, 1.1.1.1', '08.8.4.4', '240.0.0.1', '203.0.113.1', '100.64.0.1',
    '192.168.0.1', '::ffff:8.8.4.4', '2a06:98c0:3600::103', '8.8.4.4\n', null]) {
    assert.equal(allowedIpv4(value), false, value);
  }
});

test('blocks workers.dev even with a configured key and plausible header', async () => {
  const host = 'fnb.example.workers.dev';
  const response = await worker.fetch(new Request(`https://${host}/attendance-finalize`, {
    method: 'POST', headers: { 'CF-Connecting-IP': '8.8.4.4' },
  }), { ATTENDANCE_SIGNING_KEY: key, ATTENDANCE_ZONE_HOST: host });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' });
});

test('blocks marked Worker subrequests before contacting origin', async () => {
  const host = 'attendance.example.com';
  const response = await worker.fetch(new Request(`https://${host}/attendance-finalize`, {
    method: 'POST', headers: { 'CF-Connecting-IP': '8.8.4.4', 'CF-Worker': 'example.com' },
  }), { ATTENDANCE_SIGNING_KEY: key, ATTENDANCE_ZONE_HOST: host });
  assert.equal(response.status, 403);
});
