import { useCallback, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { departmentFilters, listDepartments } from '@/src/phase2/departments';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { ProtectedScreen } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { employeeStyles as styles } from '@/src/styles/employees/employeeShared.styles';
import { theme } from '@/src/styles/theme';

const roles: { label: string; value?: EmployeeDirectoryRow['role'] }[] = [
  { label: 'Tất cả' },
  { label: 'ADMIN', value: 'ADMIN' },
  { label: 'MANAGER', value: 'MANAGER' },
  { label: 'EMPLOYEE', value: 'EMPLOYEE' },
];

function initials(row: EmployeeDirectoryRow) {
  const source = row.full_name || row.email;
  return source.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

export default function EmployeesScreen() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<EmployeeDirectoryRow['role'] | undefined>();
  const [active, setActive] = useState<boolean | undefined>(true);
  const [departmentId, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const { profile } = useSession();

  const load = useCallback(async () => {
    const result = await listEmployees({ searchText: search, role, active, departmentId });
    if (result.error) throw result.error;
    return result.data ?? [];
  }, [active, departmentId, role, search]);
  const { data: rows = [], loading, error, refresh } = useFocusedScheduleData(load);
  const reload = () => { void refresh(); void departments.refresh(); };

  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
        <ScheduleHeader title="Nhân viên" />
        <View style={styles.header}>
          <Text style={styles.subtitle}>Quản lý đội ngũ và phân công chi nhánh</Text>
          {profile?.role === 'ADMIN' && <Pressable accessibilityRole="button" style={styles.addButton} onPress={() => router.push('/employees/new')}><Text style={styles.addButtonText}>+ Thêm</Text></Pressable>}
        </View>
        <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput accessibilityLabel="Tìm kiếm nhân viên" style={styles.searchInput} placeholder="Tìm theo tên hoặc mã" placeholderTextColor={theme.colors.placeholder} value={search} onChangeText={setSearch} onSubmitEditing={() => { Keyboard.dismiss(); void refresh(); }} returnKeyType="search" /></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {roles.map((item) => <Pressable key={item.label} accessibilityRole="button" style={[styles.filterButton, item.value === role && styles.filterButtonActive]} onPress={() => setRole(item.value)}><Text style={[styles.filterText, item.value === role && styles.filterTextActive]}>{item.label}</Text></Pressable>)}
          <Pressable accessibilityRole="button" style={[styles.filterButton, active === true && styles.filterButtonActive]} onPress={() => setActive(active === true ? undefined : true)}><Text style={[styles.filterText, active === true && styles.filterTextActive]}>Đang hoạt động</Text></Pressable>
          <Pressable accessibilityRole="button" style={[styles.filterButton, active === false && styles.filterButtonActive]} onPress={() => setActive(active === false ? undefined : false)}><Text style={[styles.filterText, active === false && styles.filterTextActive]}>Đã ngừng</Text></Pressable>
        </ScrollView>
        <Choices anchored label="Bộ phận" selected={[departmentId]} options={departmentFilters(departments.data ?? [])} onSelect={setDepartment} />
        <Action disabled={loading || departments.loading} onPress={reload}>Làm mới</Action>
        <Feedback error={error || departments.error} />
        {loading && rows.length === 0 ? <View style={styles.empty}><ActivityIndicator color={theme.colors.action} /><Text style={styles.emptyText}>Đang tải dữ liệu...</Text></View> : rows.length === 0 && !error ? <View style={styles.empty}><Text style={styles.emptyTitle}>Chưa có nhân viên phù hợp</Text><Text style={styles.emptyText}>Thử thay đổi từ khóa hoặc bộ lọc để xem thêm dữ liệu.</Text></View> : rows.map((item) => <Pressable key={item.user_id} accessibilityRole="button" style={styles.card} onPress={() => router.push(`/employees/${item.user_id}`)}>
          <View style={styles.cardTop}><View style={styles.avatar}><Text style={styles.avatarText}>{initials(item)}</Text></View><View style={styles.cardMain}><Text style={styles.cardName}>{item.full_name || item.email}</Text><Text style={styles.cardMeta}>{item.employee_code} · {item.email}</Text></View><View style={styles.roleBadge}><Text style={styles.roleText}>{item.role}</Text></View></View>
          <View style={styles.cardBottom}><Text style={styles.detailText}>{item.branch_name || 'Chưa phân chi nhánh'} · {item.department_name || 'Chưa phân bộ phận'}</Text><Text style={item.is_active ? styles.activeText : styles.inactiveText}>{item.is_active ? 'ĐANG HOẠT ĐỘNG' : 'ĐÃ NGỪNG'}</Text></View>
        </Pressable>)}
        {profile?.role === 'ADMIN' && <Pressable accessibilityRole="button" style={[styles.addButton, styles.footerAddButton]} onPress={() => router.push('/employees/new')}><Text style={styles.addButtonText}>+ Thêm tài khoản nhân viên hoặc quản lý</Text></Pressable>}
      </ScrollView>
    </View>
  </ProtectedScreen>;
}
