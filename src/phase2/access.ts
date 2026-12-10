import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { createElement, Fragment, type ReactNode } from 'react';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { theme } from '@/src/styles/theme';

const { colors } = theme;

export function ProtectedScreen({ children, roles }: { children: ReactNode; roles?: AppRole[] }) {
  const { session, profile, loading } = useSession();
  if (loading) return createElement(View, { style: styles.center }, createElement(ActivityIndicator, { color: colors.action }));
  if (!session || !profile) return createElement(Redirect, { href: '/login' });
  if (roles && !roles.includes(profile.role)) return createElement(View, { style: styles.center }, createElement(Text, null, 'Không có quyền truy cập.'));
  return createElement(Fragment, null, children);
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: 20, paddingTop: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 26, fontWeight: '700', marginBottom: 16, color: colors.navy },
  input: { backgroundColor: colors.white, borderColor: colors.borderStrong, borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 10 },
  row: { backgroundColor: colors.white, borderRadius: 10, padding: 14, marginBottom: 10 },
  muted: { color: colors.muted },
});
