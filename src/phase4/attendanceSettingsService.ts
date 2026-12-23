import { supabase } from '@/src/lib/supabase';
import { businessDate } from '@/src/phase3/dates';
import { defaults, type Settings } from './attendanceSettings';

export async function readSettings(history = false): Promise<Settings> {
  const { data, error } = await supabase.rpc('attendance_settings_read', { p_history: history });
  // Older databases still enforce the original windows until the migration is installed.
  if (!history && error?.code === 'PGRST202') {
    return { legacy: true, today: businessDate(), rows: [{ ...defaults, revision: 1, effective_date: '0001-01-01' }] };
  }
  if (error) throw error;
  return data as Settings;
}

export async function saveSettings(date: string, values: string[]) {
  const [p_early, p_late, p_last, p_checkout, p_out] = values.map(Number);
  const { error } = await supabase.rpc('attendance_settings_save', {
    p_date: date, p_early, p_late, p_last, p_checkout, p_out,
  });
  if (error) throw error;
}
