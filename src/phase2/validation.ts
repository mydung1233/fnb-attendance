import type { AppRole } from '@/src/auth/rbac';

export type BranchDraft = { branchCode: string; name: string; latitude: number; longitude: number; radiusM: number };

const IPV4_PART = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4_PATTERN = new RegExp(`^${IPV4_PART}(?:\\.${IPV4_PART}){3}$`);

export function isPublicIpv4(value: string): boolean {
  const normalized = value.trim();
  if (!IPV4_PATTERN.test(normalized)) return false;
  const [a, b, c] = normalized.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113) || a >= 224) return false;
  return true;
}

export function isFallbackCoordinate(latitude: number, longitude: number): boolean {
  return (latitude === 21 && longitude === 105) || (latitude === 16.047079 && longitude === 108.20623);
}

export function validateWifiConfig(ip: string, enabled: boolean): string | null {
  if (enabled && !isPublicIpv4(ip)) return 'Khi bật xác thực IP, cần nhập Public IPv4 hợp lệ.';
  if (ip.trim() && !isPublicIpv4(ip)) return 'Địa chỉ phải là Public IPv4 định tuyến công cộng.';
  return null;
}

export function validateBranchDraft(input: BranchDraft): string | null {
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(input.branchCode.trim())) return 'Mã chi nhánh không hợp lệ.';
  if (input.name.trim().length < 1 || input.name.trim().length > 120) return 'Tên chi nhánh không hợp lệ.';
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) return 'Latitude không hợp lệ.';
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) return 'Longitude không hợp lệ.';
  if (!Number.isInteger(input.radiusM) || input.radiusM < 10 || input.radiusM > 5000) return 'Bán kính phải từ 10 đến 5000 mét.';
  return null;
}

export function canManageBranches(role: AppRole): boolean { return role === 'ADMIN'; }
export function canCreateManagedAccount(role: AppRole): boolean { return role === 'ADMIN'; }
export function canEditEmployeeBusinessData(role: AppRole): boolean { return role === 'ADMIN'; }
