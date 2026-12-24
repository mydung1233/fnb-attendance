import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action } from '@/src/components/scheduling/Workspace';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { businessDate } from '@/src/phase3/dates';
import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { Icon } from '@/src/hrm/UI';
import { dateLabel, hours, money, rateLabel, states, type Addition, type Category, type Row, type Status } from './model';
import { s } from './styles';

export function Badge({ status }: { status: Status }) {
  return <Text style={[s.badge,status === 'INCOMPLETE' && s.warning,status === 'DRAFT' && s.neutral]}>{states[status]}</Text>;
}

function Person({ row }: { row: Row }) {
  return <View style={s.bar}>
    <EmployeeAvatar userId={row.employee} name={row.name} size={34} />
    <View style={{ flex: 1 }}>
      <Text style={s.label}>{row.name}</Text><Text style={s.muted}>{row.code}{row.department && ' · ' + row.department}</Text>
    </View>
  </View>;
}

function Running({ row }: { row: Row }) {
  return <>{row.active?.map((a,i) =>
    <Text key={i} style={a.amount == null ? s.error : s.link}>
      {a.shift} · Đang làm {hours(a.minutes)} · {a.amount == null ? 'Thiếu đơn giá' : 'Ước tính ' + money(a.amount)} (chưa cộng)
    </Text>)}</>;
}

export function PayrollList({ rows, open }: { rows: Row[]; open: (row: Row) => void }) {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= 1270;
  if (!wide) return <View style={{ gap: 10 }}>{rows.map(row =>
    <Pressable key={row.employee + row.branchId} accessibilityRole="button" onPress={() => open(row)}
      style={({pressed}) => [s.box, pressed && s.hot]}>
      <View style={s.between}><View style={s.grow}><Person row={row} /></View><Badge status={row.status} /></View>
      <Text style={s.muted}>{row.branch}{row.regular || row.ot ? ' · ' + rateLabel(row) : ''}</Text>
      <View style={s.between}>
        <Text style={s.text}>Lương thường {money(row.normalPay)}</Text>
        <Text style={s.text}>OT {money(row.otPay)}</Text>
      </View>
      <View style={s.between}>
        <Text style={s.text}>Thưởng {money(row.bonus ?? 0)}</Text>
        <Text style={s.text}>Phụ cấp {money(row.allowance ?? 0)}</Text>
      </View>
      <View style={s.between}>
        <Text style={s.text}>{hours(row.regular) + ' · OT ' + hours(row.ot)}</Text>
        <View><Text style={[s.muted,s.right]}>Tổng thực nhận</Text><Text style={s.amount}>{money(row.total)}</Text></View>
      </View>
      <Running row={row} />
    </Pressable>)}</View>;
  const labels = ['Nhân viên','Giờ công','Lương theo công','Lương OT','Thưởng','Phụ cấp','Tổng thực nhận','Trạng thái','Chi tiết'];
  const widths = [2.2,0.85,1.4,1.08,1.08,1.08,1.55,1.25,0.55];
  return <View style={s.table}>
    <View style={[s.tr,s.hot]}>{labels.map((label,i) =>
      <Text key={i} style={[s.muted,{flex:widths[i]},i>=1 && i<=6 && s.right]}>{label}</Text>)}</View>
    {rows.map(row => <Pressable key={row.employee + row.branchId} accessibilityRole="button"
      accessibilityLabel={'Chi tiết lương ' + row.name} onPress={() => open(row)}
      style={({hovered,pressed}) => [s.line,s.tr,(hovered || pressed) && s.hot]}>
      <View style={{flex:widths[0]}}><Person row={row} /><Text style={s.muted}>{row.branch}</Text><Running row={row} /></View>
      <Text style={[s.text,s.right,{flex:widths[1]}]}>{hours(row.regular+row.ot)}</Text>
      {[row.normalPay,row.otPay,row.bonus ?? 0,row.allowance ?? 0,row.total].map((value,i) =>
        <Text key={i} style={[s.text,s.right,{flex:widths[i+2]},i===4 && s.link]}>{money(value)}</Text>)}
      <View style={{flex:widths[7]}}><Badge status={row.status} /></View>
      <View style={{flex:widths[8],alignItems:'center'}}><Icon name="chevron-forward" size={17} /></View>
    </Pressable>)}
  </View>;
}

function Pair({ label, value }: { label: string; value: string }) {
  return <View style={s.between}><Text style={[s.text,{flexShrink:1}]}>{label}</Text><Text style={[s.label,s.right]}>{value}</Text></View>;
}

type Edit = (item?: Addition, cancel?: boolean) => void;

function AdditionGroup({ row, category, edit }: { row: Row; category: Category; edit?: Edit }) {
  const [expanded,setExpanded] = useState(!!edit);
  const items = row.additions?.filter(a => a.category === category) ?? [];
  const bonus = category === 'BONUS';
  return <View style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" disabled={!items.length} accessibilityState={{ expanded: !!items.length && expanded }}
      style={s.between} onPress={() => setExpanded(!expanded)}>
      <View style={s.bar}>
        <Text style={s.text}>{bonus ? 'Thưởng' : 'Phụ cấp'}</Text>
        {!!items.length && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} />}
      </View>
      <Text style={s.label}>{money((bonus ? row.bonus : row.allowance) ?? 0)}</Text>
    </Pressable>
    {expanded && items.map(item => <View key={item.id} style={[s.line, { paddingLeft: 10 }]}>
      <Pair label={item.kind} value={money(item.amount)} />
      {!!item.note && <Text style={s.muted}>{item.note}</Text>}
      {edit && <View style={[s.bar, { justifyContent: 'flex-end' }]}>
        <Action compact onPress={() => edit(item)}>Sửa</Action>
        <Action compact onPress={() => edit(item,true)}>Hủy khoản</Action>
      </View>}
    </View>)}
  </View>;
}

export function SlipDetails({ row, month, close, edit, inline }: { inline?: boolean; row: Row; month: string; close: () => void; edit?: Edit }) {
  const [expanded,setExpanded] = useState(false);
  const periods = new Map<string,number>();
  for (const line of row.lines) {
    if (!line.regular && !line.ot) continue;
    const key = line.effective && line.hourly ? 'Từ ' + dateLabel(line.effective) + ' · ' + money(line.hourly) + '/giờ' : 'Thiếu mức lương';
    periods.set(key,(periods.get(key) ?? 0) + line.regular + line.ot);
  }
  const additions = <>
    {edit && <Action onPress={() => edit()}>Thêm khoản cộng</Action>}
    <AdditionGroup row={row} category="BONUS" edit={edit} />
    <AdditionGroup row={row} category="ALLOWANCE" edit={edit} />
  </>;
  const content = <>
    <View style={s.between}><View style={s.grow}><Person row={row} /></View><Badge status={row.status} /></View>
    <Text style={s.muted}>{row.branch} · Tháng {dateLabel(month)}{row.version ? ' · Bảng công v' + row.version : ''}</Text>
    <View style={[s.focus,s.between]}>
      <Text style={s.label}>{row.status === 'CLOSED' || row.status === 'PAID' ? 'Tổng thực nhận' : 'Thu nhập dự kiến'}</Text>
      <Text style={s.amount}>{money(row.total)}</Text>
    </View>
    <Running row={row} />
    <Pair label="Đơn giá cơ bản / giờ" value={rateLabel(row)} />
    <Pair label="Tổng giờ công" value={hours(row.regular+row.ot)} />
    <Pair label="Số ca hoàn tất" value={String(row.shifts)} />
    <Pair label="Giờ thường" value={hours(row.regular)} />
    <Pair label={'Giờ OT × ' + row.factor} value={hours(row.ot)} />
    {!!periods.size && <View style={[s.line,{gap:10}]}>{Array.from(periods,([label,minutes]) =>
      <Pair key={label} label={label} value={hours(minutes)} />)}</View>}
    <Pair label="Lương theo công" value={money(row.normalPay)} />
    <Pair label="Lương OT" value={money(row.otPay)} />
    {additions}
    {row.status === 'DRAFT' && <Text style={s.muted}>Tạm tính theo công đã hoàn tất, thưởng và phụ cấp.</Text>}
    {row.missing && <Text style={s.error}>Cần bổ sung đơn giá có hiệu lực cho kỳ này.</Text>}
    {!!row.paidAt && <Text style={s.muted}>Xác nhận thanh toán ngày {dateLabel(businessDate(new Date(row.paidAt)))}</Text>}
    {row.lines.some(line => line.date) && <Action onPress={() => setExpanded(!expanded)}>
      {expanded ? 'Thu gọn' : 'Chi tiết theo ngày và ca'}
    </Action>}
    {expanded && <>
      <Text style={s.muted}>Tiền từng ca chỉ để đối chiếu. Tổng lương làm tròn một lần trong kỳ.</Text>
      {row.lines.map(line => <View style={s.line} key={line.id}>
        <Pair label={dateLabel(line.date!) + ' · ' + line.shift} value={money(line.amount)} />
        <Text style={s.muted}>{hours(line.regular)} · OT {hours(line.ot)} · {line.hourly ? money(line.hourly) + '/giờ' : line.regular || line.ot ? 'Thiếu đơn giá' : 'Không cần đơn giá'}</Text>
      </View>)}
    </>}
  </>;
  if (inline) return <View style={s.box}>{content}</View>;
  return Platform.OS === 'web' ? <CatalogDialog title="Chi tiết lương" width={600} close={close}>{content}</CatalogDialog>
    : <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={{flex:1}}>
        <View style={[s.between,{padding:16}]}><Text style={s.title}>Chi tiết lương</Text><Action onPress={close}>Đóng</Action></View>
        <ScrollView contentContainerStyle={s.content}>{content}</ScrollView>
      </SafeAreaView>
    </Modal>;
}
