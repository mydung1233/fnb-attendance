import validation from '../scripts/phase2-fixture-validation.cjs';

const manifest = {
  projectRef: 'bxsnyhzcewnzkpcvumlo',
  tag: 'EBC7B69D8C1B',
  branches: [
    { id: 'branch-a', branch_code: 'P2-A-EBC7B69D8C1B' },
    { id: 'branch-b', branch_code: 'P2-B-EBC7B69D8C1B' },
  ],
  accounts: [{}, {}, {}, {}],
};

describe('Phase 2 fixture marker validation', () => {
  test('matches the exact branch code and name generated from the manifest tag', () => {
    expect(validation.validateBranchMarkers(manifest, [
      { id: 'branch-a', branch_code: 'P2-A-EBC7B69D8C1B', name: 'PHASE2 TEST BRANCH A' },
      { id: 'branch-b', branch_code: 'P2-B-EBC7B69D8C1B', name: 'PHASE2 TEST BRANCH B' },
    ])).toMatchObject({ ok: true });
  });

  test.each([
    ['missing-branch', [{ id: 'branch-a', branch_code: 'P2-A-EBC7B69D8C1B', name: 'PHASE2 TEST BRANCH A' }]],
    ['branch-code-mismatch', [{ id: 'branch-a', branch_code: 'P2-A-WRONG', name: 'PHASE2 TEST BRANCH A' }, { id: 'branch-b', branch_code: 'P2-B-EBC7B69D8C1B', name: 'PHASE2 TEST BRANCH B' }]],
    ['branch-name-mismatch', [{ id: 'branch-a', branch_code: 'P2-A-EBC7B69D8C1B', name: 'WRONG' }, { id: 'branch-b', branch_code: 'P2-B-EBC7B69D8C1B', name: 'PHASE2 TEST BRANCH B' }]],
  ])('reports %s without weakening the marker check', (reason, branches) => {
    expect(validation.validateBranchMarkers(manifest, branches).reason).toBe(reason);
  });

  test('distinguishes permission denial from a marker mismatch', () => {
    expect(validation.validateBranchMarkers(manifest, null, { code: '42501', message: 'permission denied' } as never)).toMatchObject({ ok: false, reason: 'permission-denied', metadata: { code: '42501' } });
  });
});
