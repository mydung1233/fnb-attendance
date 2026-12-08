export const supplementalLabels = {
  MISSING_IN: 'Bổ sung giờ vào',
  MISSING_OUT: 'Bổ sung giờ ra',
  MISSING_BOTH: 'Bổ sung cả giờ vào và ra',
  CORRECTION: 'Điều chỉnh giờ chấm công',
  OVERTIME: 'Bổ sung giờ làm thêm',
  UNASSIGNED: 'Bổ sung ca làm việc',
} as const;

export type SupplementalType = keyof typeof supplementalLabels;
export const supplementalTypes = Object.keys(supplementalLabels) as SupplementalType[];
export const supplementalTitle = 'Yêu cầu bổ sung chấm công';
