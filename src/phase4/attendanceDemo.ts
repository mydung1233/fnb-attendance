import { verificationFactors } from './checkIn';

export const demoShift = {
  branch: 'Chi nhánh mẫu',
  name: 'Ca đêm mẫu',
  start: '2026-01-15T22:00:00+07:00',
  end: '2026-01-16T06:00:00+07:00',
};

export type AttendanceDemo = { step: number; checkIn: string | null; checkOut: string | null };
export const initialDemo: AttendanceDemo = { step: 0, checkIn: null, checkOut: null };

export function advanceDemo(state: AttendanceDemo): AttendanceDemo {
  if (state.checkOut || state.step >= verificationFactors.length) return state;
  return { ...state, step: state.step + 1 };
}

export function recordDemo(state: AttendanceDemo): AttendanceDemo {
  if (state.checkOut || state.step !== verificationFactors.length) return state;
  return state.checkIn
    ? { ...state, step: 0, checkOut: demoShift.end }
    : { ...state, step: 0, checkIn: demoShift.start };
}
