import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { createElement, Fragment, type ReactNode } from 'react';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';

export function ProtectedScreen({ children, roles }: { children: ReactNode; roles?: AppRole[] }) {
  const { session, profile, loading } = useSession();
  if (loading) return createElement(View, { style: styles.center }, createElement(ActivityIndicator));
  if (!session || !profile) return createElement(Redirect, { href: '/login' });
  if (roles && !roles.includes(profile.role)) return createElement(View, { style: styles.center }, createElement(Text, null, 'Không có quyền truy cập.'));
  return createElement(Fragment, null, children);
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc', padding: 20, paddingTop: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 26, fontWeight: '700', marginBottom: 16, color: '#0f172a' },
  input: { backgroundColor: '#fff', borderColor: '#cbd5e1', borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 10 },
  row: { backgroundColor: '#fff', borderRadius: 10, padding: 14, marginBottom: 10 },
  muted: { color: '#64748b' },
});
