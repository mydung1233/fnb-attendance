import { loadTasksBySchedule } from '@/src/hrm/dashboardTasks';
import { formatCalendarDate } from '@/src/phase3/dates';

const mockReturns = jest.fn();
const mockRange = jest.fn(() => ({ returns: mockReturns }));
const mockIn = jest.fn(() => ({ order: () => ({ range: mockRange }) }));
jest.mock('@/src/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ in: mockIn }) }) },
}));
jest.mock('@/src/phase3/service', () => ({}));

beforeEach(() => jest.clearAllMocks());

it('does not query tasks for an empty schedule list', async () => {
  expect(await loadTasksBySchedule([])).toEqual(new Map());
  expect(mockIn).not.toHaveBeenCalled();
});

it('preserves task order across pages and starts a new batch after 50 schedules', async () => {
  const ids = Array.from({ length: 51 }, (_, i) => String(i));
  const page = Array.from({ length: 200 }, (_, id) => ({ schedule_id: '0', id }));
  const next = { schedule_id: '0', id: 200 };
  const last = { schedule_id: '50', id: 201 };
  mockReturns.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: [next] })
    .mockResolvedValueOnce({ data: [last] });
  const tasks = await loadTasksBySchedule(ids);
  expect(mockRange.mock.calls).toEqual([[0, 199], [200, 399], [0, 199]]);
  expect(mockIn.mock.calls).toEqual([
    ['schedule_id', ids.slice(0, 50)], ['schedule_id', ids.slice(0, 50)], ['schedule_id', ['50']],
  ]);
  expect(tasks.get('0')).toEqual([...page, next]);
  expect(tasks.get('50')).toEqual([last]);
});

it('propagates a failed page instead of presenting an empty list', async () => {
  const error = new Error('query failed');
  mockReturns.mockResolvedValueOnce({ error });
  await expect(loadTasksBySchedule(['1'])).rejects.toBe(error);
});

it.each([['2026-12', '12/2026'], ['2026-12-01', '01/12/2026']])('formats %s without a timezone conversion', (value, expected) => {
  expect(formatCalendarDate(value)).toBe(expected);
});
