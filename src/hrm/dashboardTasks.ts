import { supabase } from '@/src/lib/supabase';
import { addDays } from '@/src/phase3/dates';
import { listSchedules } from '@/src/phase3/service';
import type { ShiftTask } from '@/src/phase5/service';

type PendingTask = Pick<ShiftTask, 'id' | 'title'> & { schedule_id: string };

export async function loadPersonalTasks(uid: string, date: string) {
  const schedules = await listSchedules({ employeeId: uid, start: addDays(date, -1), end: addDays(date, 14), status: 'SCHEDULED' });
  const rows = new Map(schedules.map(shift => [shift.id, shift]));
  const ids = [...rows.keys()];
  const batchSize = 80;
  const tasks: PendingTask[] = [];
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const { data, error } = await supabase.from('shift_tasks').select('id,title,schedule_id')
      .in('schedule_id', ids.slice(offset, offset + batchSize)).is('completed_at', null).order('created_at').order('id').limit(100);
    if (error) throw error;
    tasks.push(...data);
  }
  return tasks.map(task => ({ ...task, shift: rows.get(task.schedule_id)! }))
    .sort((a, b) => a.shift.scheduled_start_at.localeCompare(b.shift.scheduled_start_at));
}

export async function loadTasksBySchedule(ids: string[]) {
  const batchSize = 50;
  const pageSize = 200;
  const tasks = new Map<string, ShiftTask[]>();
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const batch = ids.slice(offset, offset + batchSize);
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await supabase.from('shift_tasks').select('schedule_id,id,title,completed_at,reviewed_at,review_note')
        .in('schedule_id', batch).order('id').range(start, start + pageSize - 1).returns<(ShiftTask & { schedule_id: string })[]>();
      if (error) throw error;
      for (const task of data) {
        const group = tasks.get(task.schedule_id) ?? [];
        group.push(task);
        tasks.set(task.schedule_id, group);
      }
      if (data.length < pageSize) break;
    }
  }
  return tasks;
}
