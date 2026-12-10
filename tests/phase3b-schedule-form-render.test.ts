import { createElement, type ReactElement, type ReactNode } from 'react';
import { ScheduleForm } from '@/src/components/scheduling/ScheduleForm';
import type { Branch } from '@/src/phase2/types';
import { useSchedulingData } from '@/src/phase3/hooks';

jest.mock('@/src/phase3/hooks', () => ({ useSchedulingData: jest.fn() }));
jest.mock('@/src/phase3/service', () => ({}));
jest.mock('@/src/lib/supabase', () => ({}));
jest.mock('@/src/auth/SessionProvider', () => ({}));
jest.mock('@/src/phase2/access', () => ({}));
jest.mock('expo-router', () => ({}));
jest.mock('react-native-safe-area-context', () => ({}));
jest.mock('react-native', () => {
  const { Children, createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    // React Native Web checks the children before React DOM discards empty strings.
    View: ({ children }: { children?: ReactNode }) => {
      for (const child of Children.toArray(children)) {
        if (typeof child === 'string' || typeof child === 'number') {
          throw new Error(`Unexpected raw text in View: ${JSON.stringify(child)}`);
        }
      }
      return createElement('div', null, children);
    },
    Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
    Pressable: ({ children }: { children?: ReactNode }) => createElement('button', null, children),
    ScrollView: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
    TextInput: () => null,
    Platform: { OS: 'web' },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  };
});

const { renderToStaticMarkup } = jest.requireActual<{ renderToStaticMarkup: (element: ReactElement) => string }>('react-dom/server.node');
const branch: Branch = {
  id: 'branch', branch_code: 'B', name: 'Chi nhánh A', address: '', latitude: 0, longitude: 0,
  attendance_radius_m: 100, is_active: true, wifi_public_ipv4: null, wifi_verification_enabled: false,
};

test.each([
  ['', false],
  ['Không thể tải dữ liệu.', true],
])('renders the schedule form with lookup error %p', (error, showsRetry) => {
  jest.mocked(useSchedulingData).mockReturnValue({
    data: undefined, loading: false, error, refresh: jest.fn(),
  });
  const markup = renderToStaticMarkup(createElement(ScheduleForm, {
    initialDate: '2026-12-03', weekDays: [], branch, branches: [branch], isAdmin: false,
    bulk: false, pending: false, blocked: false, employeeLabel: (id) => id,
    onSubmit: jest.fn(), onClose: jest.fn(),
  }));

  expect(markup.includes('Tải lại lựa chọn')).toBe(showsRetry);
});
