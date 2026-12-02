const PRODUCTION_PROJECT_REF = 'bxsnyhzcewnzkpcvumlo';

function projectRefFromUrl(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Supabase URL must be HTTPS and must not contain credentials.');
  return parsed.hostname.split('.')[0];
}

function assertStagingTarget(url, operation, environment = process.env) {
  const projectRef = projectRefFromUrl(url);
  if (projectRef === PRODUCTION_PROJECT_REF) throw new Error(`Refusing ${operation}: the configured Supabase project is production.`);
  if (environment.PHASE2_TARGET_ENV !== 'staging') throw new Error(`Refusing ${operation}: set PHASE2_TARGET_ENV=staging explicitly.`);
  if (!environment.PHASE2_STAGING_PROJECT_REF || environment.PHASE2_STAGING_PROJECT_REF !== projectRef) {
    throw new Error(`Refusing ${operation}: PHASE2_STAGING_PROJECT_REF must exactly match the Supabase URL project ref.`);
  }
  return projectRef;
}

module.exports = { PRODUCTION_PROJECT_REF, assertStagingTarget, projectRefFromUrl };
