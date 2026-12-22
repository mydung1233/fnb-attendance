import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SuccessToast } from '@/src/components/scheduling/AssignmentToast';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { desktopMinWidth } from '@/src/styles/workspace.styles';
import { theme } from '@/src/styles/theme';
import { DataRow, ui, useContentWidth } from './DashboardUI';
import { Icon, type IconName } from './UI';

const c = theme.colors;
const web = Platform.OS === 'web';
const statuses = [{ id: 'all', label: 'Tất cả trạng thái' }, { id: 'active', label: 'Đang hoạt động' }, { id: 'inactive', label: 'Ngừng hoạt động' }];

function Tool({ label, icon, press, disabled }: { label: string; icon: IconName; press: () => void; disabled?: boolean }) {
  const button = <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    style={({ hovered, pressed }) => [s.icon, (hovered || pressed) && s.hover]} onPress={press}>
    <Icon name={icon} size={18} color={disabled ? c.disabled : c.muted} />
  </Pressable>;
  return web ? <div title={label}>{button}</div> : button;
}

export function CatalogDialog({ title, children, close, pending, footer, error, width = 520 }: {
  title: string; children: ReactNode; close: () => void; pending?: boolean; footer?: ReactNode; error?: string; width?: number;
}) {
  return <Modal transparent visible onRequestClose={() => { if (!pending) close(); }}>
    <SafeAreaView style={s.overlay}>
      <KeyboardAvoidingView style={s.center} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        <View accessibilityViewIsModal style={[s.panel, { maxWidth: width, maxHeight: '96%' }]}>
          <View style={s.dialogHead}>
            <Text accessibilityRole="header" style={[s.fill, s.title]}>{title}</Text>
            <Tool label="Đóng" icon="close" press={close} disabled={pending} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.form}>{children}</ScrollView>
          {!!error && <View style={{ paddingHorizontal: 16 }}><Feedback error={error} /></View>}
          <View style={s.footer}>
            <Action disabled={pending} onPress={close}>{footer ? 'Hủy' : 'Đóng'}</Action>
            {footer}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

type Row = {
  id: string; name: string; detail: string; searchText?: string; active: boolean; cells: string[];
  edit: () => void; toggle?: () => void; readOnly?: boolean;
};

function Options({ row, table, disabled }: { row: Row; table: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const label = (row.readOnly ? 'Xem ' : 'Chỉnh sửa ') + row.name;
  const more = 'Thao tác · ' + row.name;
  const choices = (close: () => void) => <>
    {!table && <Pressable accessibilityRole="button" style={s.option} onPress={() => { close(); row.edit(); }}>
      <Text style={ui.body}>{row.readOnly ? 'Xem chi tiết' : 'Chỉnh sửa'}</Text>
    </Pressable>}
    {row.toggle && <Pressable accessibilityRole="button" style={s.option} onPress={() => { close(); row.toggle?.(); }}>
      <Text style={[ui.body, row.active && { color: c.dangerText }]}>{row.active ? 'Ngừng hoạt động' : 'Kích hoạt lại'}</Text>
    </Pressable>}
  </>;
  if (!table) return <>
    <Tool label={more} icon="ellipsis-horizontal" disabled={disabled} press={() => setOpen(true)} />
    {open && <CatalogDialog title={row.name} close={() => setOpen(false)}>{choices(() => setOpen(false))}</CatalogDialog>}
  </>;
  return <View style={s.line}>
    <Tool label={label} icon={row.readOnly ? 'eye-outline' : 'create-outline'} press={row.edit} disabled={disabled} />
    {row.toggle && <div className="catalog-more">
      <FilterPopover label={more} caption="•••" disabled={disabled}>{choices}</FilterPopover>
    </div>}
  </View>;
}

function Notice({ message }: { message: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 3200);
    return () => clearTimeout(timer);
  }, []);
  if (web) return <SuccessToast result={message} message={message} />;
  return visible ? <View style={s.notice}><Feedback success={message} /></View> : null;
}

export function Catalog({ title, columns, weights, rows, numbered, loading, pending, error, success,
  refresh, add, addDisabled, scope, children }: {
  title: string; columns: string[]; weights: number[]; rows: Row[]; numbered?: boolean;
  loading: boolean; pending?: boolean; error?: string | null; success?: string; refresh: () => void;
  add?: () => void; addDisabled?: boolean; scope?: ReactNode; children?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const { width } = useWindowDimensions();
  const content = useContentWidth();
  const table = web && content >= 720;
  const small = content < 600;
  const tight = !!scope && content < 920;
  const query = search.trim().toLocaleLowerCase();
  const matches = rows.filter(row => (status === 'all' || row.active === (status === 'active')) &&
    (row.searchText ?? (row.detail + ' ' + row.name)).toLocaleLowerCase().includes(query));
  const headers = [...(numbered ? ['STT'] : []), ...columns, 'Trạng thái', 'Thao tác'];
  const sizes = [...(numbered ? [0.48] : []), ...weights, 1.6, 1.22];
  const filters = <View style={[s.line, { gap: 8 }, small && s.fill]}>
    <View style={small ? s.fill : { width: 172 }}>
      <FilterSelect label="Trạng thái" value={status} options={statuses} onChange={setStatus} />
    </View>
    <Tool label="Làm mới" icon="refresh" press={refresh} disabled={loading || pending} />
  </View>;
  return <SafeAreaView style={s.safe}>
    {web && <style>{catalogCss}</style>}
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, table && { padding: 20 }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
      {(!web || width < desktopMinWidth) && <ScheduleHeader title={title} />}
      <View nativeID="catalog-list" style={s.panel}>
        <View style={s.toolbar}>
          <View style={[s.search, small ? { width: '100%' } : { flexGrow: 1, flexBasis: tight ? 165 : 240, maxWidth: 300 }]}>
            <Icon name="search-outline" size={17} color={c.muted} />
            <TextInput accessibilityLabel="Tìm kiếm" placeholder={'Tìm ' + title.toLocaleLowerCase()} placeholderTextColor={c.placeholder}
              style={[s.fill, ui.body, { height: 36 }]} value={search} onChangeText={setSearch} />
            {!!search && <Tool label="Xóa tìm kiếm" icon="close" press={() => setSearch('')} />}
          </View>
          {scope && <View style={small ? { width: '100%' } : { width: tight ? 162 : 194 }}>{scope}</View>}
          {filters}
          {add && <Pressable accessibilityRole="button" accessibilityLabel={'Thêm ' + title.toLocaleLowerCase()}
            disabled={pending || addDisabled} onPress={add}
            style={({ hovered, pressed }) => [s.add, (hovered || pressed) && { backgroundColor: c.actionHover },
              (pending || addDisabled) && { backgroundColor: c.disabled }]}>
            <Icon name="add" color={c.white} size={18} />
            {!small && !tight && <Text style={s.addLabel}>Thêm mới</Text>}
          </Pressable>}
        </View>
        <Feedback loading={loading || pending} error={error || undefined} />
        {table && <DataRow compact header cells={headers} weights={sizes} />}
        {matches.map((row, index) => {
          const state = <Text key="status" style={[s.status, row.active && { color: c.successText }]}>
            {row.active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
          </Text>;
          const actions = <Options key="actions" row={row} table={table} disabled={pending || loading} />;
          return table ? <DataRow compact key={row.id} weights={sizes}
            cells={[...(numbered ? [String(index + 1)] : []), ...row.cells, state, actions]} /> :
            <View key={row.id} style={s.mobileRow}>
              <Pressable accessibilityRole="button" disabled={pending || loading} style={[s.fill, { gap: 4 }]} onPress={row.edit}>
                <Text style={[ui.body, { fontWeight: '600' }]}>{row.name}</Text>
                <Text style={s.secondary}>{row.detail}</Text>
              </Pressable>
              <View style={{ maxWidth: '36%', alignItems: 'flex-end' }}>{state}{actions}</View>
            </View>;
        })}
        {!matches.length && !loading && !error && <Text style={[s.secondary, { padding: 16 }]}>Không có dữ liệu phù hợp.</Text>}
        <Text style={s.total}>Tổng cộng {matches.length} bản ghi</Text>
      </View>
    </ScrollView>
    {!!success && <Notice key={success} message={success} />}
    {children}
  </SafeAreaView>;
}

const catalogCss = `
#catalog-list .fnb-filter-trigger { min-height:38px;height:38px;font-size:14px;font-weight:500;border-radius:7px;padding:0 10px }
#catalog-list .catalog-more .fnb-filter-trigger { width:36px;height:36px;min-height:36px;border:none;background:transparent;justify-content:center;padding:0;color:${c.muted} }
#catalog-list .catalog-more span[aria-hidden] { display:none }
#catalog-list .catalog-more .fnb-filter-trigger:hover { background:${c.lightBlue} }
`;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background },
  page: { padding: 12, gap: 12, paddingBottom: 36 },
  fill: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: web ? 36 : 44, height: web ? 36 : 44, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  hover: { backgroundColor: c.lightBlue },
  panel: { width: '100%', backgroundColor: c.white, borderRadius: 10, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  toolbar: { padding: 12, gap: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: web ? 38 : 44, paddingLeft: 10,
    borderWidth: 1, borderColor: c.borderStrong, borderRadius: 7 },
  add: { marginLeft: 'auto', height: web ? 38 : 44, paddingHorizontal: 13, borderRadius: 7, gap: 6,
    flexDirection: 'row', alignItems: 'center', backgroundColor: c.action },
  addLabel: { fontSize: 14, color: c.white, fontWeight: '600' },
  option: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '600', color: c.ink },
  status: { fontSize: 13, color: c.muted, textAlign: 'auto' },
  secondary: { fontSize: 13, lineHeight: 19, color: c.muted },
  mobileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderColor: c.border },
  total: { padding: 14, fontSize: 13, color: c.muted, borderTopWidth: 1, borderColor: c.border },
  overlay: { flex: 1, backgroundColor: c.overlay },
  center: { flex: 1, padding: 12, justifyContent: 'center', alignItems: 'center' },
  dialogHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border },
  form: { padding: 16, gap: 10 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', padding: 12, borderTopWidth: 1, borderColor: c.border },
  notice: { position: 'absolute', bottom: 36, alignSelf: 'center', padding: 12, borderRadius: 8, backgroundColor: c.successSoft },
});
