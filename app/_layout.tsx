import { Stack } from 'expo-router';
import { SessionProvider } from '@/src/auth/SessionProvider';
import { AppShell } from '@/src/hrm/AppShell';
import { ReminderRuntime } from '@/src/notifications/ReminderRuntime';

export default function RootLayout() {
  return <SessionProvider><AppShell><Stack screenOptions={{ headerShown: false }} /></AppShell><ReminderRuntime /></SessionProvider>;
}
