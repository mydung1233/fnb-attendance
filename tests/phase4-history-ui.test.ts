import { createElement } from 'react';
import { AttendanceHistoryFilters } from '@/src/phase4/AttendanceHistoryScreen';
import type { AppRole } from '@/src/auth/rbac';

jest.mock('@/src/phase2/departments', () => ({
  ...jest.requireActual('@/src/phase2/departments'), listDepartments: async () => [],
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/src/phase5/service', () => ({ loadLabels: jest.fn(), loadTimesheet: jest.fn() }));
jest.mock('@/src/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/src/phase2/access', () => ({ ProtectedScreen: jest.fn() }));
jest.mock('@/src/phase3/hooks', () => ({ useFocusedScheduleData: jest.fn() }));
jest.mock('@/src/phase4/historyService', () => ({ listAttendanceHistory: jest.fn() }));
jest.mock('@/src/components/scheduling/ScheduleHeader', () => ({ ScheduleHeader: jest.fn() }));
jest.mock('@/src/hrm/UI', () => ({ Icon: () => null }));
jest.mock('@/src/components/scheduling/Workspace', () => ({
  Choices: ({ label }: { label: string }) => jest.requireActual('react').createElement('button', null, label),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.fn() }));
jest.mock('react-native', () => {
  const { createElement: create } = jest.requireActual<typeof import('react')>('react');
  return {
    View: ({ children }: { children: React.ReactNode }) => create('div', null, children),
    StyleSheet: { create: (styles: object) => styles },
  };
});

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (node: React.ReactNode) => string;
}>('react-dom/server');

it.each<{ role: AppRole; peopleFilters: boolean }>([
  { role: 'EMPLOYEE', peopleFilters: false },
  { role: 'MANAGER', peopleFilters: true },
  { role: 'ADMIN', peopleFilters: true },
])('renders the permitted filter controls for $role', ({ role, peopleFilters }) => {
  const html = renderToStaticMarkup(createElement(AttendanceHistoryFilters, {
    role, rows: [], filters: { branchId: '', employeeId: '', state: '' }, onChange: jest.fn(),
  }));
  expect(html).toContain('<button>Trạng thái</button>');
  expect(html.includes('<button>Chi nhánh</button>')).toBe(peopleFilters);
  expect(html.includes('<button>Nhân viên</button>')).toBe(peopleFilters);
});
