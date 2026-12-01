/**
 * @param {string} name
 * @param {Record<string, string | undefined>} [environment]
 * @returns {string | null}
 */
function getEnvironmentPassword(name, environment = process.env) {
  if (!Object.prototype.hasOwnProperty.call(environment, name)) return null;
  return environment[name] ?? '';
}

function formatAuthFailure(error) {
  return `code=${error?.code ?? 'unknown'}, status=${error?.status ?? 'unknown'}`;
}

module.exports = { formatAuthFailure, getEnvironmentPassword };
