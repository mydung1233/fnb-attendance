import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

export const stickyEmployee = { position: 'sticky', left: 0 } as unknown as ViewStyle;
export const stickyHeader = { position: 'sticky', top: 0 } as unknown as ViewStyle;

export function AttendanceGridViewport({ children }: { children: ReactNode }) {
  return <div tabIndex={0} aria-label="Bảng chấm công có thể cuộn" style={{ overflow: 'auto', height: '100%' }}>{children}</div>;
}
