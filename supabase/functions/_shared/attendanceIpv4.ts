const ipv4Pattern = /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/;

// Conservative public-address check based on the retired ingress probe.
const specialRanges = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const;

function toInteger(ip: string) {
  return ip.split('.').reduce((value, octet) => value * 256 + Number(octet), 0);
}

export function parsePublicIpv4(value: string) {
  if (value.length > 15 || !ipv4Pattern.test(value) || value !== value.trim()
    || value.split('.').some((octet) => Number(octet) > 255)) return null;
  const address = toInteger(value);
  return specialRanges.some(([start, bits]) =>
    address >>> (32 - bits) === toInteger(start) >>> (32 - bits)) ? null : value;
}

function configuredHost(configured: string | null) {
  // Postgres inet can serialize a host with its explicit /32 suffix.
  return configured ? parsePublicIpv4(configured.replace(/\/32$/, '')) : null;
}

// The current hosted preview has no trusted ingress adapter. This result cannot
// be used as evidence of a branch IPv4 match, regardless of the configuration.
export function previewBranchIpv4(configured: string | null) {
  return configuredHost(configured)
    ? 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED' : 'MANDATORY_IP_UNCONFIGURED';
}

// This compares address values. The caller labels the provenance separately.
export function compareBranchIpv4(configured: string | null, reportedIpv4: string | null) {
  if (reportedIpv4 === null) return 'PUBLIC_IPV4_TRUST_NOT_ESTABLISHED';
  const observed = parsePublicIpv4(reportedIpv4);
  if (!observed) return 'IP_OBSERVATION_INVALID';
  const expected = configuredHost(configured);
  if (!expected) return 'MANDATORY_IP_UNCONFIGURED';
  return expected === observed ? 'IP_MATCH' : 'IP_MISMATCH';
}
