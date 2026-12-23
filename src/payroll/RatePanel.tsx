import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Action, Field } from '@/src/components/scheduling/Workspace';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { RequestPicker } from '@/src/phase5/RequestPicker';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { isWorkDate } from '@/src/phase3/dates';
import { addRate, history } from './service';
import { amountDigits, dateLabel, money } from './model';
import { MoneyInput } from './MoneyInput';
import { s } from './styles';

export function RatePanel({ id, admin }: { id: string; admin: boolean }) {
  const result = useFocusedScheduleData(useCallback(() => history(id), [id]));
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const data = result.data;
  const current = data?.rates.find(r => r.effective <= data.today);
  async function save() {
    if (!isWorkDate(date)) return setError('Chọn ngày áp dụng hợp lệ.');
    if (amountDigits(amount) === null || +amount <= 0 || +amount > 2147483647)
      return setError('Nhập mức lương nguyên dương trong phạm vi cho phép.');
    if (note.length > 500) return setError('Ghi chú tối đa 500 ký tự.');
    setPending(true);
    try {
      await addRate(id,date,+amount,note);
      setOpen(false);
      await result.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không thể lưu mức lương.'); }
    finally { setPending(false); }
  }
  return <View style={[s.box,s.between]}>
    <View style={s.grow}>
      <Text style={s.label}>Thông tin lương</Text>
      {current ? <>
        <Text style={s.title}>{money(current.hourly)}/giờ</Text>
        <Text style={s.muted}>Áp dụng từ {dateLabel(current.effective)}</Text>
      </> : <Text style={s.text}>{result.loading ? 'Đang tải…' : result.error || 'Chưa thiết lập mức lương hiện tại'}</Text>}
    </View>
    {result.error ? <Action onPress={() => void result.refresh()}>Thử lại</Action> :
      <Action disabled={!data} onPress={() => {
        setDate(data?.today ?? ''); setAmount(''); setNote(''); setError(''); setOpen(true);
      }}>{admin ? 'Thiết lập lương' : 'Lịch sử lương'}</Action>}
    {open && data && <CatalogDialog title="Thông tin lương" close={() => setOpen(false)} error={error} pending={pending}
      footer={admin ? <Action kind="primary" disabled={pending} onPress={() => void save()}>Lưu mức lương</Action> : undefined}>
      {admin && <>
        <Text style={s.label}>Mức lương mới (đ/giờ)</Text>
        <MoneyInput style={s.input} accessibilityLabel="Mức lương mới" placeholder="25.000"
          value={amount} onChangeText={setAmount} />
        <RequestPicker mode="date" label="Ngày bắt đầu áp dụng" value={date} fallback={data.today} onChange={setDate} />
        <Field label="Ghi chú (tùy chọn)" value={note} onChange={setNote} />
        {data.rates.some(r => r.effective === date) && <Text style={s.muted}>Mức lưu sau cùng có hiệu lực cho ngày này. Kỳ đã chốt giữ nguyên.</Text>}
      </>}
      <Text style={s.title}>Lịch sử thay đổi</Text>
      {!data.rates.length && <Text style={s.muted}>Chưa có mức lương.</Text>}
      {data.rates.map((r,i) => <View key={i} style={s.line}>
        <View style={s.between}><Text style={s.text}>{dateLabel(r.effective)}</Text>
          <Text style={s.label}>{money(r.hourly)}/giờ</Text></View>
        {!!r.note && <Text style={s.muted}>{r.note}</Text>}
      </View>)}
    </CatalogDialog>}
  </View>;
}

