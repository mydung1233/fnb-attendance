import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ConfirmationDialog, ReasonField, Warning } from '@/src/components/ConfirmationDialog';
import { Action } from '@/src/components/scheduling/Workspace';
import { formatCalendarDate, formatInstant } from '@/src/phase3/dates';
import { saveAbsences } from './timesheetClosing';
import type { TimesheetRow } from './timesheet';

export function AbsenceInfo({ row }: { row: TimesheetRow }) {
  const z = row.zero;
  return z?.resolved && z.reason ? <Text style={{ color: '#475569' }}>
    {z.actor} · {z.confirmed_at && formatInstant(z.confirmed_at)} · {z.reason}
  </Text> : null;
}

type Choice = { row: TimesheetRow; name: string };
export function AbsenceButton({ choices, refresh, bulk = false }: {
  choices: Choice[]; refresh: () => Promise<unknown>; bulk?: boolean;
}) {
  const [items, setItems] = useState<Choice[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const candidates = choices.filter(({ row }) => row.zero?.eligible || (!bulk && row.zero?.can_cancel));
  if (!items.length && !candidates.length) return null;
  const cancel = !bulk && !!(items[0] ?? candidates[0]).row.zero?.can_cancel;
  const title = cancel ? 'Hủy xác nhận vắng' : bulk ? 'Xác nhận vắng hàng loạt' : 'Xác nhận vắng';
  const ids = new Set(selected);
  const rows = items.filter(({ row }) => ids.has(row.schedule.id)).map(item => item.row);
  async function submit() {
    setBusy(true);
    try {
      await saveAbsences(rows, reason, cancel);
      setItems([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể lưu xác nhận.');
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  function check(label: string, checked: boolean, toggle: () => void, key: string) {
    return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked }} disabled={busy}
      style={{ paddingVertical: 11 }} onPress={toggle}>
      <Text style={{ color: checked ? '#00796b' : '#334155' }}>{checked ? '☑' : '☐'}  {label}</Text>
    </Pressable>;
  }
  return <>
    <Action onPress={() => {
      setItems(candidates); setSelected(bulk ? [] : [candidates[0].row.schedule.id]); setReason(''); setError('');
    }}>{title}</Action>
    {!!items.length && <ConfirmationDialog title={title} close={() => setItems([])} busy={busy} error={error}
      disabled={!rows.length || (!cancel && !reason.trim())} confirm={() => void submit()}
      label={cancel ? 'Đồng ý hủy' : 'Xác nhận'}>
      <Text style={{ fontWeight: '700' }}>{rows.length} ca · {new Set(rows.map(row => row.schedule.employee_id)).size} nhân viên</Text>
      <View>
        {bulk && check('Chọn tất cả ca hợp lệ', rows.length === items.length,
          () => setSelected(rows.length === items.length ? [] : items.map(i => i.row.schedule.id)), 'all')}
        {items.map(({ row: { schedule: s }, name }) => {
          const label = [name, formatCalendarDate(s.work_date), s.shift_name_snapshot].join(' · ');
          return bulk ? check(label, ids.has(s.id), () => setSelected(ids.has(s.id)
            ? selected.filter(id => id !== s.id) : [...selected, s.id]), s.id) : <Text key={s.id}>{label}</Text>;
        })}
      </View>
      <Warning>{cancel ? 'Ca này sẽ trở lại trạng thái thiếu chấm công.' : 'Các ca được chọn sẽ được ghi nhận vắng không phép và tính 0 công.'}</Warning>
      {!cancel && <ReasonField label="Lý do xác nhận vắng *" placeholder="Nhập lý do xác nhận vắng"
        busy={busy} value={reason} onChange={setReason} />}
    </ConfirmationDialog>}
  </>;
}
