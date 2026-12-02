import { StyleSheet } from 'react-native';

export const branchAutocompleteStyles = StyleSheet.create({
  container: { position: 'relative', zIndex: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderColor: '#dbe4ef', borderWidth: 1, borderRadius: 11, minHeight: 48, paddingHorizontal: 13 },
  icon: { color: '#64748b', fontSize: 21, marginRight: 8 },
  input: { flex: 1, color: '#0f2747', fontSize: 15 },
  provinceInput: { color: '#334e68', fontSize: 12, borderColor: '#dbe4ef', borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginTop: 7 },
  loading: { position: 'absolute', right: 14, top: 15 },
  error: { color: '#b91c1c', fontSize: 12, marginTop: 6 },
  suggestionList: { backgroundColor: '#fff', borderColor: '#dbe4ef', borderWidth: 1, borderRadius: 11, marginTop: 6, overflow: 'hidden' },
  suggestion: { borderBottomColor: '#eef2f7', borderBottomWidth: 1, padding: 13 },
  primaryText: { color: '#0f2747', fontSize: 14, fontWeight: '700' },
  secondaryText: { color: '#64748b', fontSize: 12, marginTop: 3 },
});
