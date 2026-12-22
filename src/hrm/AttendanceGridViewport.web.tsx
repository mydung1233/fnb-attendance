import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

export const stickyEmployee = { position: 'sticky', left: 0 } as unknown as ViewStyle;
export const stickyHeader = { position: 'sticky', top: 0 } as unknown as ViewStyle;

export function AttendanceGridViewport({ children }: { children: ReactNode }) {
  return <>
    <style>{`
      #attendance-week-filters .fnb-filter-trigger,
      #attendance-week-filters [role="button"],
      #attendance-week-filters input {
        min-height: 36px;
        padding-inline: 8px;
        font-size: 12px;
        gap: 4px;
      }
    `}</style>
    <div tabIndex={0} aria-label="Bảng chấm công có thể cuộn"
      style={{ overflow: 'auto', overscrollBehaviorX: 'contain', height: '100%', isolation: 'isolate' }}>
      {children}
    </div>
  </>;
}
