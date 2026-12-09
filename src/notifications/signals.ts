const refreshListeners = new Set<() => void>();
const inboxListeners = new Set<() => void>();

export function refreshReminders() { refreshListeners.forEach(listener => listener()); }
export function onReminderRefresh(listener: () => void) {
  refreshListeners.add(listener);
  return () => { refreshListeners.delete(listener); };
}

export function shiftInboxChanged() { inboxListeners.forEach(listener => listener()); }
export function onShiftInboxChange(listener: () => void) {
  inboxListeners.add(listener);
  return () => { inboxListeners.delete(listener); };
}
