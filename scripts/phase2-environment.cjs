function readValue(environment, name) {
  const value = environment[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function missingMessage(names) {
  return `Missing required environment variables: ${names.join(', ')}. Values are not displayed.`;
}

function validateServiceRoleSecretKey(value) {
  if (typeof value !== 'string' || value.length < 30 || value.length > 512) return 'invalid length';
  if (!value.startsWith('sb_secret_')) return 'invalid prefix';
  if (/\s/.test(value)) return 'contains whitespace';
  return null;
}

function validateTemporaryPassword(value) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 256) return 'invalid length';
  if (/\s/.test(value)) return 'contains whitespace';
  const categories = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((pattern) => pattern.test(value)).length;
  if (categories < 3) return 'must contain at least three character categories';
  return null;
}

function requireBusinessAcceptanceEnvironment(environment = process.env) {
  const values = {
    url: readValue(environment, 'EXPO_PUBLIC_SUPABASE_URL') ?? readValue(environment, 'SUPABASE_URL'),
    publishableKey: readValue(environment, 'EXPO_PUBLIC_SUPABASE_KEY'),
    serviceKey: readValue(environment, 'SUPABASE_SERVICE_ROLE_KEY'),
    adminPassword: readValue(environment, 'PHASE2_ADMIN_PASSWORD'),
    expoPassword: readValue(environment, 'PHASE2_EXPO_PASSWORD'),
  };
  const missing = [];
  if (!values.url) missing.push('EXPO_PUBLIC_SUPABASE_URL (or SUPABASE_URL)');
  if (!values.publishableKey) missing.push('EXPO_PUBLIC_SUPABASE_KEY');
  if (!values.serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!values.adminPassword) missing.push('PHASE2_ADMIN_PASSWORD');
  if (!values.expoPassword) missing.push('PHASE2_EXPO_PASSWORD');
  if (missing.length > 0) throw new Error(missingMessage(missing));
  return values;
}

function requireExpoPasswordPreparationEnvironment(environment = process.env) {
  const values = {
    url: readValue(environment, 'EXPO_PUBLIC_SUPABASE_URL') ?? readValue(environment, 'SUPABASE_URL'),
    serviceKey: readValue(environment, 'SUPABASE_SERVICE_ROLE_KEY'),
    expoPassword: readValue(environment, 'PHASE2_EXPO_PASSWORD'),
  };
  const missing = [];
  if (!values.url) missing.push('EXPO_PUBLIC_SUPABASE_URL (or SUPABASE_URL)');
  if (!values.serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!values.expoPassword) missing.push('PHASE2_EXPO_PASSWORD');
  if (missing.length > 0) throw new Error(missingMessage(missing));
  return values;
}

module.exports = {
  requireBusinessAcceptanceEnvironment,
  requireExpoPasswordPreparationEnvironment,
  validateServiceRoleSecretKey,
  validateTemporaryPassword,
};
