import { useCallback, useState } from 'react';
import { AppState, ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { ProtectedScreen } from '@/src/phase2/access';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { currentAttendanceMonth, shiftMonth } from '@/src/phase4/history';
import { MonthPicker } from '@/src/phase5/TimesheetDashboard';
import { exportWorkbook } from '@/src/phase5/export';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { Action, Field } from '@/src/components/scheduling/Workspace';
import { ConfirmationDialog, Warning } from '@/src/components/ConfirmationDialog';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { dateLabel, hours, money, reportRows, states, totals, type Change, type Row } from './model';
import { addFactor, changePayroll, readMine, readPayroll } from './service';
import { payrollWorkbook } from './workbook';
import { RatePanel } from './RatePanel';
import { Badge, PayrollList, SlipDetails } from './SlipDetails';
import { s } from './styles';
import { AdditionDialog, type Editor } from './AdditionDialog';

const actions = { CLOSE: 'Chốt lương', REOPEN: 'Mở lại bảng lương', PAY: 'Xác nhận đã thanh toán', FACTOR: 'Hệ số OT' };

export function PayrollScreen({ mine = false }: { mine?: boolean }) {
  const { profile } = useSession();
  const { month } = useLocalSearchParams<{ month?: string }>();
  const initial = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= currentAttendanceMonth() ? month : currentAttendanceMonth();
  return <ProtectedScreen roles={mine ? ['EMPLOYEE','MANAGER'] : ['ADMIN','MANAGER']}>
    {profile && <Page key={profile.id + profile.role + initial + mine} uid={profile.id} role={profile.role} mine={mine} initial={initial} />}
  </ProtectedScreen>;
}

function Page({ uid, role, mine, initial }: { uid: string; role: AppRole; mine: boolean; initial: string }) {
  const admin = role === 'ADMIN' && !mine;
  const [month,setMonth] = useState(initial);
  const [picked,setPicked] = useState('');
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('');
  const [detail,setDetail] = useState<Row>();
  const [editor,setEditor] = useState<Editor>();
  const [confirmedToken,setConfirmedToken] = useState('');
  const [action,setAction] = useState<Change | 'FACTOR'>();
  const [input,setInput] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const branches = useFocusedScheduleData(useCallback(async () => mine ? [] : managementBranches(role), [mine,role]));
  const branch = branches.data?.find(b => b.id === picked) ?? branches.data?.[0];
  const branchId = branch?.id;
  const data = useFocusedScheduleData(useCallback(async () => {
    if (mine) return { month, rows: await readMine(month), report: undefined };
    if (!branchId) return null;
    const report = await readPayroll(branchId,month);
    return { month, rows: reportRows(report), report };
  }, [mine,month,branchId]));
  const result = data.data?.month === month && (mine || data.data?.report?.branch === branchId) ? data.data : null;
  const report = result?.report;
  const rows = result?.rows ?? [];
  const active = detail && rows.find(r => r.employee === detail.employee && r.branchId === detail.branchId);
  const editable = admin && report && !data.loading && !busy && (report.status === 'DRAFT' || report.status === 'INCOMPLETE');
  const selected = mine ? rows.find(r => r.branchId === picked) ?? rows[0] : undefined;
  const refresh = data.refresh;
  const polling = !data.loading && !busy && !editor && !action && rows.some(r => r.status !== 'CLOSED' && r.status !== 'PAID');
  useFocusEffect(useCallback(() => {
    if (!polling) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 60000);
    return () => clearInterval(timer);
  },[polling,refresh]));
  const visible = rows.filter(r => (!mine || r === selected) && (!filter || r.status === filter) &&
    (r.name + ' ' + r.code).toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
  const sum = totals(visible);
  const all = totals(rows);
  const latest = currentAttendanceMonth();
  const years = Array.from({length: Math.max(6,+latest.slice(0,4) - +month.slice(0,4) + 1)}, (_,i) => String(+latest.slice(0,4)-i));
  const loading = data.loading || branches.loading;
  const open = (kind: Change | 'FACTOR') => {
    setConfirmedToken(report?.token ?? '');
    setError(''); setInput(kind === 'FACTOR' ? String(report?.factor ?? 1) : ''); setAction(kind);
  };
  async function confirm() {
    if (!action || !report || busy) return;
    setError(''); setBusy(true);
    try {
      if (report.token !== confirmedToken) throw new Error('Dữ liệu đã thay đổi. Vui lòng đóng và kiểm tra lại.');
      if (action === 'FACTOR') {
        const value = input.trim().replace(',','.');
        if (!/^\d+(\.\d{1,4})?$/.test(value) || +value<=0 || +value>100) throw new Error('Nhập hệ số lớn hơn 0, tối đa 100 và tối đa 4 số thập phân.');
        await addFactor(value);
      } else {
        if (action === 'REOPEN' && !input.trim()) throw new Error('Nhập lý do mở lại.');
        await changePayroll(report, action, input.trim());
      }
      setAction(undefined);
      await data.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không thể lưu bảng lương.'); }
    finally { setBusy(false); }
  }
  async function download() {
    if (!admin || !report || busy) return;
    setBusy(true); setError('');
    try {
      const fresh = await readPayroll(report.branch,month);
      if (fresh.token !== report.token || fresh.status !== report.status) {
        await data.refresh();
        throw new Error('Bảng lương đã thay đổi. Kiểm tra lại trước khi xuất.');
      }
      await exportWorkbook(await payrollWorkbook(visible,month),'Bang-luong-' + month + '-' + branchId?.slice(0,8) + '.xlsx');
    } catch (err) { setError(err instanceof Error ? err.message : 'Không thể xuất Excel.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.page}>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <ScheduleHeader title={mine ? 'Phiếu lương của tôi' : 'Bảng lương'} />
      {mine && <RatePanel id={uid} admin={false} />}
      <View style={s.bar}>
        <MonthPicker month={month} latest={latest} years={years} select={setMonth} move={n => setMonth(shiftMonth(month,n))} />
        {mine && !!selected && <FilterSelect label="Chi nhánh" value={selected.branchId} onChange={setPicked}
          options={rows.map(r => ({ id:r.branchId,label:r.branch }))} />}
        {!mine && <>
          <FilterSelect label="Chi nhánh" searchable value={branchId} onChange={setPicked}
            options={(branches.data ?? []).map(b => ({ id:b.id,label:b.name }))} />
          <FilterSelect label="Trạng thái" value={filter} onChange={setFilter}
            options={[{id:'',label:'Mọi trạng thái'},...Object.entries(states).map(([id,label]) => ({id,label}))]} />
          <TextInput accessibilityLabel="Tìm nhân viên" placeholder="Tên hoặc mã nhân viên" value={query} onChangeText={setQuery}
            style={[s.input,{flexGrow:1,minWidth:150}]} />
        </>}
        <Action compact disabled={loading || busy} onPress={() => { setError(''); void branches.refresh(); void data.refresh(); }}>Làm mới</Action>
        {admin && <Action compact disabled={!report || !visible.length || loading || busy} onPress={() => void download()}>Xuất Excel</Action>}
      </View>
      {loading && <ActivityIndicator />}
      {!!(branches.error || data.error || (!action && error)) && <Text style={s.error}>{branches.error || data.error || error}</Text>}
      {!loading && !mine && !branchId && <Text style={s.muted}>Không có chi nhánh được phân quyền.</Text>}
      {report && <View style={s.between}>
        <View style={s.bar}><Badge status={report.status} />
          <Text style={s.muted}>{report.version ? 'Bảng công v' + report.version + ' · OT × ' + report.factor : 'Chưa chốt bảng công'}</Text>
        </View>
        {admin && <View style={s.bar}>
          {report.status === 'CLOSED' ? <>
            <Action disabled={busy || loading} onPress={() => open('REOPEN')}>Mở lại</Action>
            <Action disabled={busy || loading} kind="primary" onPress={() => open('PAY')}>Đã thanh toán</Action>
          </> : report.status !== 'PAID' && <>
            <Action disabled={!editable || !rows.length || loading} onPress={() => setEditor({ report })}>Thêm khoản cộng</Action>
            <Action disabled={busy || loading} onPress={() => open('FACTOR')}>Hệ số OT</Action>
            <Action disabled={busy || loading || !report.version || report.status !== 'DRAFT'} kind="primary" onPress={() => open('CLOSE')}>Chốt lương</Action>
          </>}
        </View>}
      </View>}
      {report && all.missing>0 ? <Text style={s.error}>{all.missing} nhân viên thiếu đơn giá. Cần thiết lập lương trong hồ sơ trước khi chốt.</Text> : null}
      {selected && <SlipDetails inline key={month + selected.branchId} row={selected} month={month} close={() => setDetail(undefined)} />}
      {!mine && !!visible.length && <>
        <View style={[s.box,s.between]}>
          {!mine && <View style={s.grow}><Text style={s.muted}>Nhân viên</Text><Text style={s.title}>{visible.length}</Text></View>}
          <View style={s.grow}><Text style={s.muted}>Tổng giờ công</Text><Text style={s.title}>{hours(sum.regular+sum.ot)}</Text></View>
          <View style={s.grow}><Text style={s.muted}>Tổng thưởng</Text><Text style={s.title}>{money(sum.bonus)}</Text></View>
          <View style={s.grow}><Text style={s.muted}>Tổng phụ cấp</Text><Text style={s.title}>{money(sum.allowance)}</Text></View>
          <View><Text style={[s.muted,s.right]}>{sum.missing ? 'Quỹ lương đủ dữ liệu' : report?.closedAt ? 'Tổng quỹ lương' : 'Quỹ lương dự kiến'}</Text>
            <Text style={s.amount}>{sum.missing === visible.length ? '—' : money(sum.total)}</Text></View>
        </View>
        <PayrollList rows={visible} open={setDetail} />
      </>}
      {result && !loading && !visible.length && <Text style={s.muted}>{mine ? 'Chưa có phiếu lương trong tháng này.' : 'Không có nhân viên phù hợp.'}</Text>}
    </ScrollView>
    {active && !editor && <SlipDetails row={active} month={month} close={() => setDetail(undefined)}
      edit={editable && report ? (item, cancel) => setEditor({ report, employee: active.employee, item, cancel }) : undefined} />}
    {editor && <AdditionDialog editor={editor} close={() => setEditor(undefined)}
      saved={async () => { await data.refresh(); setEditor(undefined); }} />}
    {(action === 'CLOSE' || action === 'PAY') && report && <ConfirmationDialog title={actions[action]}
      subtitle={`Tháng ${month.slice(5, 7)}/${month.slice(0, 4)} · ${branch?.name ?? ''}`}
      close={() => { setAction(undefined); setError(''); }} busy={busy} error={error}
      confirm={() => void confirm()} label={action === 'PAY' ? 'Xác nhận' : 'Chốt lương'}>
      <Text style={s.text}>Toàn chi nhánh · <Text style={s.label}>{rows.length}</Text> nhân viên · <Text style={s.label}>{money(all.total)}</Text></Text>
      <Text style={s.muted}>Thưởng {money(all.bonus)} · Phụ cấp {money(all.allowance)}</Text>
      <Warning>{action === 'PAY' ? 'Chỉ ghi nhận đã trả lương, không chuyển tiền. Sau khi xác nhận không thể mở lại.' :
        'Bảng công sẽ bị khóa và nhân viên sẽ nhận được phiếu lương.'}</Warning>
    </ConfirmationDialog>}
    {(action === 'FACTOR' || action === 'REOPEN') && report && <CatalogDialog title={actions[action]} close={() => { setAction(undefined); setError(''); }}
      error={error} pending={busy} footer={<Action disabled={busy} kind="primary" onPress={() => void confirm()}>Xác nhận</Action>}>
      {action === 'FACTOR' ? <>
        <Field label="Hệ số OT cho tất cả kỳ chưa chốt" value={input} onChange={setInput} />
        <Text style={s.muted}>Dùng dấu phẩy hoặc dấu chấm, ví dụ 1,5.</Text>
      </> : <>
        <Text style={s.label}>{branch?.name} · Tháng {dateLabel(month)}</Text>
        <Text style={s.text}>Toàn chi nhánh · {rows.length} nhân viên · {money(all.total)}</Text>
        <Field label="Lý do mở lại" value={input} onChange={setInput} multiline />
      </>}
    </CatalogDialog>}
  </SafeAreaView>;
}

