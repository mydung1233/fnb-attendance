import { StyleSheet } from 'react-native';
import { theme } from '../theme';

const { colors } = theme;

export const branchAutocompleteStyles = StyleSheet.create({
  container: { position: 'relative', zIndex: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderColor: colors.borderStrong, borderWidth: 1, borderRadius: 11, minHeight: 48, paddingHorizontal: 13 },
  icon: { color: colors.muted, fontSize: 21, marginRight: 8 },
  input: { flex: 1, color: colors.navy, fontSize: 15 },
  provinceInput: { color: colors.ink, fontSize: 12, borderColor: colors.border, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginTop: 7, backgroundColor: colors.white },
  loading: { position: 'absolute', right: 14, top: 15 },
  error: { color: colors.danger, fontSize: 12, marginTop: 6 },
  suggestionList: { backgroundColor: colors.white, borderColor: colors.borderStrong, borderWidth: 1, borderRadius: 11, marginTop: 6, overflow: 'hidden' },
  suggestion: { borderBottomColor: colors.surfaceSubtle, borderBottomWidth: 1, padding: 13 },
  primaryText: { color: colors.navy, fontSize: 14, fontWeight: '700' },
  secondaryText: { color: colors.muted, fontSize: 12, marginTop: 3 },
});
