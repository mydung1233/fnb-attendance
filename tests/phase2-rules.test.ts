import { canCreateManagedAccount, canEditEmployeeBusinessData, canManageBranches, isPublicIpv4, validateBranchDraft, validateWifiConfig } from '@/src/phase2/validation';

describe('Phase 2 business validation and role boundaries', () => {
  test('only ADMIN can mutate branches or employee business data', () => {
    expect(canManageBranches('ADMIN')).toBe(true);
    expect(canManageBranches('MANAGER')).toBe(false);
    expect(canManageBranches('EMPLOYEE')).toBe(false);
    expect(canCreateManagedAccount('MANAGER')).toBe(false);
    expect(canEditEmployeeBusinessData('EMPLOYEE')).toBe(false);
  });

  test('rejects invalid branch coordinates and radius', () => {
    const valid = { branchCode: 'HN-01', name: 'Hanoi', latitude: 21.0285, longitude: 105.8542, radiusM: 100 };
    expect(validateBranchDraft(valid)).toBeNull();
    expect(validateBranchDraft({ ...valid, latitude: 91 })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, longitude: -181 })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, radiusM: 9 })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, branchCode: 'bad code' })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, latitude: Number.NaN })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, longitude: Number.POSITIVE_INFINITY })).toBeTruthy();
    expect(validateBranchDraft({ ...valid, radiusM: 10 })).toBeNull();
    expect(validateBranchDraft({ ...valid, radiusM: 5000 })).toBeNull();
    expect(validateBranchDraft({ ...valid, radiusM: 10.5 })).toBeTruthy();
  });

  test('keeps role boundaries explicit for every supported role', () => {
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const) {
      expect(canCreateManagedAccount(role)).toBe(role === 'ADMIN');
      expect(canEditEmployeeBusinessData(role)).toBe(role === 'ADMIN');
    }
  });

  test('accepts only routable public IPv4 values for optional Wi-Fi verification', () => {
    expect(isPublicIpv4('8.8.8.8')).toBe(true);
    expect(isPublicIpv4('192.168.1.10')).toBe(false);
    expect(isPublicIpv4('10.0.0.4')).toBe(false);
    expect(isPublicIpv4('127.0.0.1')).toBe(false);
    expect(isPublicIpv4('169.254.1.1')).toBe(false);
    expect(isPublicIpv4('192.0.2.10')).toBe(false);
    expect(isPublicIpv4('198.51.100.10')).toBe(false);
    expect(isPublicIpv4('203.0.113.10')).toBe(false);
    expect(isPublicIpv4('224.0.0.1')).toBe(false);
    expect(isPublicIpv4('2001:db8::1')).toBe(false);
    expect(validateWifiConfig('', false)).toBeNull();
    expect(validateWifiConfig('', true)).toBeTruthy();
    expect(validateWifiConfig('8.8.8.8', true)).toBeNull();
  });
});
