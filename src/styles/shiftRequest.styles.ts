import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const shiftRequestStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  body: { flex: 1 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: spacing.lg },
  header: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  back: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backText: { color: colors.navy, fontSize: 32, lineHeight: 36 },
  title: { flex: 1, color: colors.navy, fontSize: 21, fontWeight: '700' },
  form: { paddingVertical: spacing.lg, gap: spacing.md },
  section: { gap: spacing.md },
  sectionTitle: { color: colors.navy, fontSize: 17, fontWeight: '700', marginTop: spacing.xs },
  fieldGroup: { gap: spacing.xs },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  required: { color: colors.danger },
  fieldText: { color: colors.ink, fontSize: 15 },
  placeholder: { color: colors.muted, fontSize: 15 },
  field: { minHeight: 48, justifyContent: 'center', borderRadius: radius.small, borderWidth: 1,
    borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.white },
  readonly: { backgroundColor: colors.background },
  fieldRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  grow: { flex: 1 },
  dropdown: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: radius.small },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  selected: { backgroundColor: colors.background },
  note: { backgroundColor: colors.background, borderRadius: radius.small, padding: spacing.md,
    color: colors.navy, fontSize: 14, lineHeight: 21 },
  textarea: { minHeight: 105, textAlignVertical: 'top' },
  attachment: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.medium, borderColor: colors.muted,
    padding: spacing.md, gap: spacing.sm, alignItems: 'center', backgroundColor: colors.background },
  attachmentActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
  preview: { width: '100%', height: 180, borderRadius: radius.small, backgroundColor: colors.background },
  footer: { borderTopWidth: 1, borderColor: colors.border, paddingVertical: spacing.sm },
  submit: { minHeight: 50, borderRadius: radius.small, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  submitText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});

export const webPickerStyle = {
  boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: 48, background: colors.white,
  color: colors.ink, border: '1px solid ' + colors.border, borderRadius: radius.small,
  padding: '8px 14px', font: 'inherit', fontSize: 15,
} as const;
