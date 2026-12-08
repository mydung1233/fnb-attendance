import { StyleSheet } from 'react-native';
import { theme } from '../theme';

export const branchShellStyles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: theme.colors.background },
  header: { width: '100%', maxWidth: 1160, alignSelf: 'center', padding: theme.spacing.md, paddingBottom: 0 },
});
