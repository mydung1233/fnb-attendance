import { EmployeeAvatar, refreshEmployeeAvatars } from '@/src/hrm/EmployeeAvatar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSession } from '@/src/auth/SessionProvider';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { ProtectedScreen } from '@/src/phase2/access';
import { departmentFilters, listDepartments } from '@/src/phase2/departments';
import { listEmployees } from '@/src/phase2/service';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { employeeStyles as styles } from '@/src/styles/employees/employeeShared.styles';
import { directory as d } from '@/src/styles/employees/directory.styles';
import { theme } from '@/src/styles/theme';
import { DataRow, ui, useContentWidth } from './DashboardUI';
import { EmployeeAction, EmploymentStatus } from './EmployeeUI';
import { roleNames } from './taskNavigation';
import { Icon } from './UI';

type Role = EmployeeDirectoryRow['role'];
const roles: (Role | undefined)[] = [undefined, 'ADMIN', 'MANAGER', 'EMPLOYEE'];
const weights = [0.45, 0.9, 2.65, 1.22, 1.35, 1.22, 1.15, 1.25, 0.65];

function Person({ item, compact }: { item: EmployeeDirectoryRow; compact: boolean }) {
  const name = item.full_name || item.email;
  return <View style={[d.row, compact && d.fill]}>
    <EmployeeAvatar name={name} userId={item.user_id} size={34} />
    <View style={d.fill}>
      <Text style={d.name}>{name}</Text>
      {compact ? <Text style={d.meta}>{[item.employee_code, item.branch_name, item.department_name].filter(Boolean).join(' · ')}</Text>
        : !!item.full_name && !!item.email && <Text style={[d.meta, { lineHeight: 15 }]}>{item.email}</Text>}
    </View>
  </View>;
}

export default function EmployeesScreen() {
  const width = useContentWidth();
  const table = Platform.OS === 'web' && width >= 700;
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role>();
  const [active, setActive] = useState<boolean | undefined>(true);
  const [departmentId, setDepartment] = useState('');
  const [branchId, setBranch] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const { profile } = useSession();
  const viewer = profile?.role;
  const branches = useFocusedScheduleData(useCallback(async () => viewer ? managementBranches(viewer) : [], [viewer]));
  const load = useCallback(async () => {
    const result = await listEmployees({ searchText: search, role, active, departmentId, branchId });
    if (result.error) throw result.error;
    return result.data ?? [];
  }, [active, departmentId, role, search, branchId]);
  const { data: rows = [], loading, error, refresh } = useFocusedScheduleData(load);
  const reload = () => { refreshEmployeeAvatars(); void refresh(); void departments.refresh(); void branches.refresh(); };
  const apply = () => { Keyboard.dismiss(); if (draft === search) void refresh(); else setSearch(draft); };
  const create = () => router.push('/employees/new');
  const add = viewer === 'ADMIN' && <Action kind="primary" onPress={create}>+ Thêm mới</Action>;
  const tools = <>
    <View style={d.between}>
      <View style={d.row}>
        <EmployeeAction label="Quay lại" icon="arrow-back" onPress={() => router.canGoBack() ? router.back() : router.navigate('/dashboard')} />
        <Text accessibilityRole="header" style={[d.title, width < 390 && { fontSize: 19 }]}>Nhân viên</Text>
        {!table && <EmployeeAction label="Về tổng quan" icon="home-outline" onPress={() => router.navigate('/dashboard')} />}
      </View>
      {!table && (width < 390 && viewer === 'ADMIN' ? <EmployeeAction label="Thêm mới" icon="person-add-outline" onPress={create} /> : add)}
    </View>
    <View style={d.wrap}>
      <View style={table ? d.select : d.fill}>
        <FilterSelect label="Chi nhánh" value={branchId} onChange={setBranch}
          options={[{ id: '', label: 'Tất cả chi nhánh' }, ...(branches.data ?? []).map(item => ({ id: item.id, label: item.name }))]} />
      </View>
      <View style={table ? d.select : d.fill}>
        <FilterSelect label="Bộ phận" value={departmentId} options={departmentFilters(departments.data ?? [])} onChange={setDepartment} />
      </View>
      {!table && <View style={{ width: '100%' }} />}
      <View style={[d.search, !table && { flexBasis: 120 }]}>
        <Icon name="search-outline" size={16} color={theme.colors.muted} />
        <TextInput accessibilityLabel="Tìm kiếm nhân viên" style={d.input} placeholder="Tên hoặc mã NV"
          placeholderTextColor={theme.colors.placeholder} value={draft} onChangeText={setDraft} onSubmitEditing={apply} returnKeyType="search" />
      </View>
      <Action onPress={apply}>Lọc</Action>
      <EmployeeAction label="Làm mới" disabled={loading} icon="refresh" onPress={reload} />
      <FilterPopover label="Bộ lọc nâng cao" caption={table ? (role || active !== true ? 'Đã lọc' : 'Nâng cao') : '•••'} minWidth={222}>
        {() => <View style={d.options}>
          <Text style={ui.caption}>Vai trò</Text>
          {roles.map(value => <Pressable key={value ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: role === value }}
            onPress={() => setRole(value)} style={[d.option, role === value && d.hover]}>
            <Text style={ui.body}>{value ? roleNames[value] : 'Tất cả vai trò'}</Text>
          </Pressable>)}
          <Text style={ui.caption}>Trạng thái</Text>
          {[undefined, true, false].map(value => <Pressable key={String(value)} accessibilityRole="button"
            accessibilityState={{ selected: active === value }} onPress={() => setActive(value)} style={[d.option, active === value && d.hover]}>
            <Text style={ui.body}>{value === undefined ? 'Tất cả trạng thái' : value ? 'Đang làm việc' : 'Đã ngừng'}</Text>
          </Pressable>)}
        </View>}
      </FilterPopover>
      {table && !!add && <View style={{ marginLeft: 'auto' }}>{add}</View>}
    </View>
    <Feedback error={error || departments.error || branches.error} />
    {loading && !rows.length ? <ActivityIndicator accessibilityLabel="Đang tải nhân viên" color={theme.colors.action} />
      : !rows.length && !error && <View style={styles.empty}><Text style={styles.emptyTitle}>Chưa có nhân viên phù hợp</Text>
        <Text style={styles.emptyText}>Thử thay đổi từ khóa hoặc bộ lọc.</Text></View>}
  </>;
  const entries = rows.map((item, index) => {
    const open = () => router.push(`/employees/${item.user_id}`);
    const status = <EmploymentStatus key="status" active={item.is_active} />;
    return table ? <DataRow key={item.user_id} weights={weights} onPress={open} cells={[
      String(index + 1), item.employee_code, <Person key="name" item={item} compact={false} />, item.phone || '—',
      item.branch_name || '—', item.department_name || '—', roleNames[item.role], status,
      <div key="view" title="Xem hồ sơ"><Icon name="eye-outline" size={18} /></div>,
    ]} /> : <Pressable key={item.user_id} accessibilityRole="button" onPress={open} style={d.mobileRow}>
      <Person item={item} compact />{status}<Icon name="chevron-forward" size={15} />
    </Pressable>;
  });
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    <SafeAreaView style={d.screen}>
      {table ? <View style={[d.fill, d.desktop]}>
        {tools}
        {!!rows.length && <div tabIndex={0} aria-label="Danh sách nhân viên" style={{ overflow: 'auto', borderRadius: 10, minHeight: 0 }}>
          <div style={{ minWidth: 1060, display: 'flex', flexDirection: 'column' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 1 }}>
              <DataRow header weights={weights} cells={['STT', 'Mã NV', 'Nhân viên', 'Điện thoại', 'Chi nhánh', 'Bộ phận', 'Vai trò', 'Trạng thái', 'Hồ sơ']} />
            </div>
            {entries}
          </div>
        </div>}
      </View> : <ScrollView contentContainerStyle={d.page} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
        {tools}<View style={d.surface}>{entries}</View>
      </ScrollView>}
    </SafeAreaView>
  </ProtectedScreen>;
}
