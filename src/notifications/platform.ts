import type { Reminder } from './reminders';

export type PushEnvironmentStatus = {
  mode: 'web' | 'expo-go' | 'missing-project-id' | 'native-ready';
  easProjectId: string | null;
  label: string;
  detail: string;
};

export function pushEnvironmentStatus(): PushEnvironmentStatus {
  return {
    mode: 'web',
    easProjectId: null,
    label: 'Trình duyệt Web · Thông báo khi mở tab',
    detail: 'Nhắc ca hoạt động khi tab ứng dụng đang mở và được trình duyệt cấp quyền thông báo.',
  };
}

export const permission = async (_request = false): Promise<string> =>
  typeof Notification === 'undefined' ? 'unsupported' : _request ? Notification.requestPermission() : Notification.permission;
export const pending = async (): Promise<{ identifier: string; data: unknown }[]> => [];
export const delivered = async (): Promise<unknown[]> => [];
export const clearDelivered = async () => {};
export const cancel = async (_identifier: string) => {};
export const schedule = async (_reminder: Reminder) => {};
export const remoteToken = async (_deviceToken?: unknown): Promise<string | null> => null;
export const listen = (_handler: (data: unknown) => void, _visible: (data: unknown) => boolean) => () => {};
export const onTokenChange = (_handler: (deviceToken: unknown) => void) => () => {};

export function present(reminder: Reminder, open: (data: unknown) => void) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const item = new Notification(reminder.title, { body: reminder.body, tag: reminder.id });
    item.onclick = () => { window.focus(); open(reminder); item.close(); };
  } catch {
    // Some mobile browsers only allow notifications through a service worker.
  }
}
