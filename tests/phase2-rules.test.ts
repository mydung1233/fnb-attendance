import { canCreateManagedAccount, canEditEmployeeBusinessData, canManageBranches, validateBranchDraft } from '@/src/phase2/validation';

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
});
