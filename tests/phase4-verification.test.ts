import { readFileSync } from 'node:fs';
import { evaluateGps } from '../supabase/functions/_shared/attendanceGps';
import { compareBranchIpv4, parsePublicIpv4, previewBranchIpv4 } from '../supabase/functions/_shared/attendanceIpv4';
import { haversineDistanceM } from '@/src/phase4/gpsValidation';
import { parseVerificationInput } from '../supabase/functions/attendance-verify/verification';
import { verifyAttendanceGps } from '@/src/phase4/verificationService';

const mockInvoke = jest.fn();
jest.mock('@/src/lib/supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

const branch = {
  latitude: 0, longitude: 0, attendance_radius_m: 100,
  wifi_verification_enabled: true, wifi_public_ipv4: '8.8.8.8/32',
};
const now = 100_000;
const sample = { latitude: 0, longitude: 0, accuracy: 30, timestamp: now };
const scheduleId = '11b8d3bc-92d5-4e2c-ac09-68e7f3939c51';

describe('Phase 4.3 server verification policy', () => {
  it.each([
    [{ accuracy: 30 }, 'GPS_WITHIN_RADIUS'],
    [{ accuracy: 30.001 }, 'GPS_ACCURACY_LOW'],
    [{ accuracy: 0 }, 'GPS_INVALID_SAMPLE'],
    [{ timestamp: now - 30_000 }, 'GPS_WITHIN_RADIUS'],
    [{ timestamp: now - 30_001 }, 'GPS_STALE'],
    [{ timestamp: now + 1 }, 'GPS_CLOCK_INVALID'],
    [{ latitude: Infinity }, 'GPS_INVALID_SAMPLE'],
    [{ mocked: true }, 'GPS_MOCKED'],
  ])('checks sample %j against the server clock and policy', (extra, expected) => {
    expect(evaluateGps({ ...sample, ...extra }, branch, branch.attendance_radius_m, now)).toBe(expected);
  });

  it('uses the authoritative radius and does not round the distance before comparing', () => {
    const nearEdge = { ...sample, latitude: 70.01 * 180 / (Math.PI * 6_371_000) };
    const distance = haversineDistanceM(nearEdge, branch)!;
    expect(distance.toFixed(1)).toBe('70.0');
    expect(evaluateGps(nearEdge, branch, branch.attendance_radius_m, now)).toBe('GPS_OUTSIDE_RADIUS');
    expect(evaluateGps({ ...nearEdge, accuracy: 100 - distance }, branch, branch.attendance_radius_m, now))
      .toBe('GPS_WITHIN_RADIUS');
    expect(evaluateGps(nearEdge, branch, 101, now))
      .toBe('GPS_WITHIN_RADIUS');
  });

  it.each([
    { branchRadius: 100 }, { distance: 0 }, { verdict: 'PASS' }, { ip: '8.8.8.8' }, { branchId: scheduleId },
  ])('rejects caller-supplied authority %j', (extra) => {
    expect(parseVerificationInput({ scheduleId, sample, ...extra })).toBeNull();
    expect(parseVerificationInput({ scheduleId, sample: { ...sample, ...extra } })).toBeNull();
  });

  it('compares reported IPv4 only in limited-assurance MVP mode and retains the strict preview', () => {
    expect(parseVerificationInput({ scheduleId, sample })?.scheduleId).toBe(scheduleId);
    const handler = readFileSync('supabase/functions/attendance-verify/index.ts', 'utf8');
    expect(handler).toContain("body?.mode === 'LIMITED_ASSURANCE_MVP'");
    expect(handler).toContain("ipv4EvidenceSource: 'CLIENT_REPORTED'");
    expect(handler).toMatch(/ipv4: mvp \? compareBranchIpv4[\s\S]+: previewBranchIpv4\(configuredIp\)/);
    expect(handler).not.toMatch(/attendance_submit/);
    expect(handler).not.toMatch(/cf-connecting-ip|x-forwarded-for|x-real-ip|sb-forwarded-for/i);
  });
});

describe('Phase 4.3 public IPv4 comparison', () => {
  it.each(['08.8.8.8', '8.8.8.256', '8.8.8.8, 1.1.1.1', '8.8.8.8/32', ' 8.8.8.8', '::ffff:8.8.8.8',
    '10.1.2.3', '100.64.0.1', '127.0.0.1', '192.0.2.1', '255.255.255.255'])('rejects %s', (value) => {
    expect(parsePublicIpv4(value)).toBeNull();
  });

  it('compares a canonical report to an inet host configuration', () => {
    expect(parsePublicIpv4('8.8.8.8')).toBe('8.8.8.8');
    expect(compareBranchIpv4('8.8.8.8/32', '8.8.8.8')).toBe('IP_MATCH');
    expect(compareBranchIpv4('8.8.8.8/32', '1.1.1.1')).toBe('IP_MISMATCH');
    expect(compareBranchIpv4('8.8.8.8/24', '8.8.8.8')).toBe('MANDATORY_IP_UNCONFIGURED');
    expect(compareBranchIpv4('8.8.8.8/32', '8.8.8.8, 8.8.8.8')).toBe('IP_OBSERVATION_INVALID');
    expect(compareBranchIpv4('8.8.8.8', null)).toBe('PUBLIC_IPV4_TRUST_NOT_ESTABLISHED');
    expect(compareBranchIpv4('8.8.8.8', '')).toBe('IP_OBSERVATION_INVALID');
    expect(compareBranchIpv4('8.8.8.8', '192.168.1.1')).toBe('IP_OBSERVATION_INVALID');
  });

  it.each(['8.8.8.8', '8.8.8.8/32'])('never passes IPv4 preview for configured host %s', (value) => {
    expect(previewBranchIpv4(value)).toBe('PUBLIC_IPV4_TRUST_NOT_ESTABLISHED');
  });

  it.each([null, '127.0.0.1', '8.8.8.8/24', '::ffff:8.8.8.8'])('rejects unsupported configuration %s', (value) => {
    expect(previewBranchIpv4(value)).toBe('MANDATORY_IP_UNCONFIGURED');
  });
});

it('treats an undeployed function or unrecognized response as unavailable', async () => {
  const signal = new AbortController().signal;
  mockInvoke.mockResolvedValueOnce({ error: new Error('unavailable') })
    .mockResolvedValueOnce({ data: { gps: 'GPS_WITHIN_RADIUS', ipv4: 'IP_MATCH' } })
    .mockResolvedValueOnce({ data: { gps: 'GPS_WITHIN_RADIUS', ipv4: 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' } })
    .mockResolvedValueOnce({ data: { gps: 'GPS_STALE', ipv4: 'MANDATORY_IP_UNCONFIGURED' } });
  expect(await verifyAttendanceGps(scheduleId, sample, signal)).toBeNull();
  expect(await verifyAttendanceGps(scheduleId, sample, signal)).toBeNull();
  expect(await verifyAttendanceGps(scheduleId, sample, signal)).toEqual({
    gps: 'GPS_WITHIN_RADIUS', ipv4: 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED',
  });
  expect(await verifyAttendanceGps(scheduleId, sample, signal)).toEqual({
    gps: 'GPS_STALE', ipv4: 'MANDATORY_IP_UNCONFIGURED',
  });
  expect(mockInvoke).toHaveBeenCalledWith('attendance-verify', { body: { scheduleId, sample }, signal, timeout: 10_000 });
});
