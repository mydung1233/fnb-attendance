import { supabase } from '@/src/lib/supabase';
import { gpsMessages } from './errors';
import type { GpsSample } from './types';

type GpsVerdict = 'GPS_WITHIN_RADIUS' | keyof typeof gpsMessages;
export type GpsServerResult = {
  gps: GpsVerdict;
  ipv4: 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' | 'MANDATORY_IP_UNCONFIGURED';
};

export async function verifyAttendanceGps(scheduleId: string, sample: GpsSample, signal: AbortSignal) {
  const { data, error } = await supabase.functions.invoke('attendance-verify', {
    body: { scheduleId, sample },
    signal,
    timeout: 10_000,
  });
  const gps: unknown = data?.gps;
  const ipv4: unknown = data?.ipv4;
  if (error || (ipv4 !== 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' && ipv4 !== 'MANDATORY_IP_UNCONFIGURED') ||
    (gps !== 'GPS_WITHIN_RADIUS' && (typeof gps !== 'string' || !Object.hasOwn(gpsMessages, gps)))) return null;
  return { gps: gps as GpsVerdict, ipv4 } satisfies GpsServerResult;
}

export async function previewAttendanceEvidence(scheduleId: string, sample: GpsSample, reportedIpv4: string, signal: AbortSignal) {
  const { data, error } = await supabase.functions.invoke('attendance-verify', {
    body: { mode: 'LIMITED_ASSURANCE_MVP', scheduleId, sample, reportedIpv4 },
    signal, timeout: 10_000,
  });
  const gps: unknown = data?.gps;
  const ipv4: unknown = data?.ipv4;
  if (error || data?.ipv4EvidenceSource !== 'CLIENT_REPORTED' ||
    (ipv4 !== 'IP_MATCH' && ipv4 !== 'IP_MISMATCH' && ipv4 !== 'IP_OBSERVATION_INVALID' && ipv4 !== 'MANDATORY_IP_UNCONFIGURED') ||
    (gps !== 'GPS_WITHIN_RADIUS' && (typeof gps !== 'string' || !Object.hasOwn(gpsMessages, gps)))) return null;
  return { gps: gps as GpsVerdict, ipv4 };
}
