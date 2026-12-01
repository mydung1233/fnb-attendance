import type { AppRole } from '@/src/auth/rbac';

export type BranchDraft = { branchCode: string; name: string; latitude: number; longitude: number; radiusM: number };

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
