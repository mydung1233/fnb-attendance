function safeErrorMetadata(error) {
  if (!error) return null;
  return {
    code: error.code ?? null,
    status: error.status ?? error.context?.status ?? null,
    message: typeof error.message === 'string' ? error.message : 'Supabase query failed',
  };
}

function expectedBranches(manifest) {
  const tag = String(manifest?.tag ?? '').trim().toUpperCase();
  return ['A', 'B'].map((suffix) => ({
    id: manifest?.branches?.find((branch) => branch.branch_code === `P2-${suffix}-${tag}`)?.id,
    branch_code: `P2-${suffix}-${tag}`,
    name: `PHASE2 TEST BRANCH ${suffix}`,
  }));
}

function validateBranchMarkers(manifest, branches, branchError = null) {
  if (branchError) {
    const metadata = safeErrorMetadata(branchError);
    const permissionDenied = metadata.code === '42501' || metadata.status === 401 || metadata.status === 403;
    return { ok: false, reason: permissionDenied ? 'permission-denied' : 'query-error', metadata };
  }
  if (!Array.isArray(branches) || branches.length !== 2) {
    return { ok: false, reason: 'missing-branch', metadata: { returnedCount: Array.isArray(branches) ? branches.length : null } };
  }
  for (const expected of expectedBranches(manifest)) {
    const actual = branches.find((branch) => branch.id === expected.id || branch.branch_code === expected.branch_code);
    if (!actual) return { ok: false, reason: 'missing-branch', metadata: { expectedBranchCode: expected.branch_code } };
    if (actual.branch_code !== expected.branch_code) return { ok: false, reason: 'branch-code-mismatch', metadata: { expectedBranchCode: expected.branch_code, actualBranchCode: actual.branch_code ?? null } };
    if (actual.name !== expected.name) return { ok: false, reason: 'branch-name-mismatch', metadata: { expectedBranchCode: expected.branch_code, actualName: actual.name ?? null } };
  }
  return { ok: true, reason: null, metadata: { returnedCount: branches.length, tag: manifest.tag } };
}

function validateManifest(manifest, projectRef) {
  if (!manifest || manifest.projectRef !== projectRef || manifest.accounts?.length !== 4 || manifest.branches?.length !== 2) return { ok: false, reason: 'manifest-mismatch' };
  if (expectedBranches(manifest).some((branch) => !branch.id)) return { ok: false, reason: 'manifest-mismatch' };
  return { ok: true, reason: null };
}

module.exports = { expectedBranches, safeErrorMetadata, validateBranchMarkers, validateManifest };
