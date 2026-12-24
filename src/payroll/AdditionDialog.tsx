import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ConfirmationDialog, ReasonField, Warning } from '../components/ConfirmationDialog';
import { FilterSelect } from '../components/scheduling/FilterSelect';
import { Icon } from '../hrm/UI';
import { additionKinds, amountDigits, dateLabel, money, type Addition, type Category, type Report } from './model';
import { changeAddition } from './service';
import { MoneyInput } from './MoneyInput';
import { s } from './styles';

export type Editor = { report: Report; employee?: string; item?: Addition; cancel?: boolean };

export function AdditionDialog({ editor, close, saved }: {
  editor: Editor; close: () => void; saved: () => Promise<unknown>;
}) {
  const { report, employee, item, cancel } = editor;
  const [selected, setSelected] = useState<string[]>(employee ? [employee] : []);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category>(item?.category ?? 'BONUS');
  const [kind, setKind] = useState(item?.kind ?? additionKinds.BONUS[0]);
  const [digits, setDigits] = useState(item ? String(item.amount) : '');
  const [note, setNote] = useState(item?.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const invalidAmount = amountDigits(digits) === null;
  const amount = invalidAmount ? 0 : Number(digits);
  const total = amount * selected.length;
  const valid = !invalidAmount && total > 0 && Number.isSafeInteger(total);
  const people = report.rows.filter(r => (r.name + ' ' + r.code).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
  const ids = new Set(selected);
  const all = people.length > 0 && people.every(r => ids.has(r.employee));
  function toggle(list: string[], remove: boolean) {
    setSelected(current => {
      const next = new Set(current);
      for (const id of list) {
        if (remove) next.delete(id);
        else next.add(id);
      }
      return [...next];
    });
  }
  function enter(text: string) {
    setError('');
    setDigits(text);
  }
  async function save() {
    if (running.current || !valid) return;
    running.current = true; setBusy(true); setError('');
    try {
      await changeAddition(report, { action: cancel ? 'CANCEL' : item ? 'EDIT' : 'ADD',
        employees: selected, item: item?.id, category, kind, amount, note: note.trim() });
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể lưu khoản cộng.');
    } finally {
      running.current = false; setBusy(false);
    }
  }
  const title = cancel ? 'Hủy khoản cộng' : item ? 'Sửa khoản cộng' : 'Thêm khoản cộng';
  return <ConfirmationDialog title={title} subtitle={report.rows[0].branch + ' · Tháng ' + dateLabel(report.month.slice(0,7))}
    close={close} confirm={() => void save()} busy={busy} error={error} disabled={!valid}
    label={cancel ? 'Xác nhận hủy' : item ? 'Lưu thay đổi' : 'Thêm khoản cộng'}>
    {employee ? <Text style={s.label}>{report.rows.find(r => r.employee === employee)?.name}</Text> :
      <View style={{ gap: 6 }}>
        <View style={s.between}>
          <Text style={s.label}>Nhân viên ({selected.length})</Text>
          <Pressable accessibilityRole="button" hitSlop={6} disabled={busy || !people.length}
            onPress={() => toggle(people.map(r => r.employee), all)}>
            <Text style={s.link}>{all ? 'Bỏ chọn' : 'Chọn tất cả'} ({people.length})</Text>
          </Pressable>
        </View>
        <TextInput accessibilityLabel="Tìm nhân viên nhận khoản cộng" placeholder="Tìm theo tên hoặc mã"
          value={search} onChangeText={setSearch} style={s.input} editable={!busy} />
        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 158, flexGrow: 0 }}>
          {!people.length && <Text style={s.muted}>Không tìm thấy nhân viên.</Text>}
          {people.map(r => <Pressable accessibilityRole="checkbox" key={r.employee}
            accessibilityState={{ checked: ids.has(r.employee) }} disabled={busy}
            style={[s.bar, { paddingVertical: 10 }]} onPress={() => toggle([r.employee], ids.has(r.employee))}>
            <Icon name={ids.has(r.employee) ? 'checkbox' : 'square-outline'} size={20} />
            <Text style={[s.text, { flex: 1 }]}>{r.name} · {r.code}</Text>
          </Pressable>)}
        </ScrollView>
      </View>}
    {cancel ? <Warning>Hủy {kind.toLocaleLowerCase('vi')} trị giá {money(amount)} trong kỳ này?</Warning> : <>
      <View style={s.bar}>
        {(['BONUS','ALLOWANCE'] as const).map(key => <Pressable key={key} accessibilityRole="radio"
          accessibilityState={{ checked: key === category }} disabled={busy} style={[s.segment, category === key && s.focus]}
          onPress={() => { if (key !== category) { setCategory(key); setKind(additionKinds[key][0]); } }}>
          <Text style={category === key ? s.link : s.text}>{key === 'BONUS' ? 'Thưởng' : 'Phụ cấp'}</Text>
        </Pressable>)}
      </View>
      <FilterSelect label="Loại khoản cộng" value={kind} onChange={setKind} disabled={busy}
        options={additionKinds[category].map(id => ({ id, label: id }))} />
      <View style={{ gap: 6 }}>
        <Text style={s.label}>Số tiền mỗi người (VNĐ) *</Text>
        <MoneyInput accessibilityLabel="Số tiền mỗi người" placeholder="0" editable={!busy}
          value={digits} onChangeText={enter} style={[s.input, s.right]} />
        {!!digits && amount === 0 && <Text style={s.error}>Chỉ nhập số tiền nguyên dương bằng VNĐ.</Text>}
      </View>
      <ReasonField label="Ghi chú trên phiếu lương" placeholder="Không bắt buộc" busy={busy} value={note} onChange={setNote} />
      <View style={[s.focus,s.between]}>
        <Text style={s.label}>{selected.length} nhân viên</Text>
        <Text style={s.amount}>{Number.isSafeInteger(total) ? money(total) : 'Số tiền quá lớn'}</Text>
      </View>
    </>}
  </ConfirmationDialog>;
}
