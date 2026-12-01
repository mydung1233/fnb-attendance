function classifyNetworkError(error) {
  const code = error?.cause?.code ?? error?.code ?? '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'DNS_ERROR';
  if (['CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID'].includes(code)) return 'TLS_ERROR';
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) return 'NETWORK_ERROR';
  if (error?.name === 'TypeError' && /fetch failed/i.test(error?.message ?? '')) return 'NETWORK_ERROR';
  return 'UNKNOWN_NETWORK_ERROR';
}

function classifyHttpStatus(status) {
  if (status === 401) return 'INVALID_API_KEY';
  if (status === 403) return 'PERMISSION_DENIED';
  return `HTTP_${status}`;
}

function classifyAuthError(error) {
  if (error?.code === 'invalid_credentials' || error?.status === 400) return 'AUTHENTICATION_ERROR';
  if (error?.status === 401) return 'INVALID_API_KEY';
  if (error?.status === 403) return 'PERMISSION_DENIED';
  return 'AUTHENTICATION_ERROR';
}

function getRequestId(response) {
  const headers = response?.headers;
  const value = headers?.get?.('x-request-id') ?? headers?.get?.('x-supabase-request-id') ?? 'none';
  return /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : 'redacted';
}

function buildSupabaseRestRequest(url, key, resource = '', query = '') {
  const path = resource ? `/rest/v1/${resource}` : '/rest/v1/';
  const separator = query ? `?${query}` : '';
  return {
    url: `${url}${path}${separator}`,
    options: {
      headers: {
        apikey: key,
        Accept: resource ? 'application/json' : 'application/openapi+json',
      },
    },
  };
}

async function supabaseRestGet(fetchImpl, url, key, resource = '', query = '') {
  const request = buildSupabaseRestRequest(url, key, resource, query);
  return fetchImpl(request.url, request.options);
}

module.exports = {
  buildSupabaseRestRequest,
  classifyAuthError,
  classifyHttpStatus,
  classifyNetworkError,
  getRequestId,
  supabaseRestGet,
};
