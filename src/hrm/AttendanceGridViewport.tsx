import type { ReactNode } from 'react';
import { ScrollView, type ViewStyle } from 'react-native';

export const stickyEmployee: ViewStyle = {};
export const stickyHeader: ViewStyle = {};

export function AttendanceGridViewport({ children }: { children: ReactNode }) {
  return <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ alignItems: 'stretch' }}>
    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">{children}</ScrollView>
  </ScrollView>;
}
