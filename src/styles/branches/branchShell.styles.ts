import { Platform, StyleSheet } from 'react-native';

export const branchShellStyles = StyleSheet.create({
  shell: { flex: 1, flexDirection: Platform.OS === 'web' ? 'row' : 'column', backgroundColor: '#f4f7fb' },
  sidebar: { ...(Platform.OS === 'web' ? { width: 236 } : { display: 'none' }), backgroundColor: '#0f2747', padding: 24, paddingTop: 32 },
  brand: { color: '#fff', fontSize: 16, fontWeight: '800', marginBottom: 28 },
  navItem: { borderRadius: 9, paddingVertical: 12, paddingHorizontal: 12, marginBottom: 6 },
  navText: { color: '#dbeafe', fontSize: 14, fontWeight: '700' },
  main: { flex: 1, minWidth: 0 },
});
