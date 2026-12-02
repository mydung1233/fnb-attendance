const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ?? character);

export function branchMarkerHtml(branchName?: string | null) {
  const label = branchName ? `<span class="branch-marker-label">${escapeHtml(branchName)}</span>` : '';
  return `<span class="branch-marker-pin" aria-hidden="true"><svg viewBox="0 0 40 52" role="img"><path d="M20 2C10.06 2 2 10.06 2 20c0 12.8 18 30 18 30s18-17.2 18-30C38 10.06 29.94 2 20 2Z" fill="#e53935" stroke="#fff" stroke-width="3"/><circle cx="20" cy="20" r="6" fill="#fff"/></svg></span>${label}`;
}

export const branchMarkerIconOptions = {
  className: 'branch-marker-icon',
  iconSize: [40, 52] as [number, number],
  iconAnchor: [20, 50] as [number, number],
  popupAnchor: [0, -46] as [number, number],
};
