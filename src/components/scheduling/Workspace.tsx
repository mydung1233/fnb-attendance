import { useCallback, useState, type ReactNode } from 'react';
import { Link } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import type { Branch } from '@/src/phase2/types';
import { useSchedulingData } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { scopedBranchId } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { ScheduleHeader } from './ScheduleHeader';
import { FilterSelect } from './FilterSelect';

export type Option = { id: string; label: string };
export const branchOption = (branch: Branch): Option => ({ id: branch.id, label: `${branch.name}${branch.is_active ? '' : ' (Ngừng hoạt động)'}` });

export function Action({ children, onPress, disabled, kind = 'secondary', compact = false }: {
  children: string; onPress: () => void; disabled?: boolean; kind?: 'primary' | 'secondary' | 'danger'; compact?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onPress={onPress}
    style={({ pressed }) => [s.button, compact && s.buttonCompact, kind === 'secondary' && s.secondary, kind === 'danger' && s.danger, hover && !disabled && s.hover, focus && s.focus, disabled && s.disabled, pressed && !disabled && s.pressed]}>
    <Text style={[s.buttonText, compact && s.buttonTextCompact, kind === 'secondary' && s.secondaryText]}>{children}</Text>
  </Pressable>;
}

export function Field({ label, value, onChange, placeholder, multiline }: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string; multiline?: boolean;
}) {
  return <View style={s.field}><Text style={s.strong}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder}
      autoCorrect={false} multiline={multiline} style={s.input} />
  </View>;
}

export function Choices({ label, options, selected, onSelect, searchable = false, multiple = false, emptyText = 'Chưa có lựa chọn',
  compact = false, dense = false, anchored = false, prefix = false }: {
  label: string; options: Option[]; selected: string[]; onSelect: (id: string) => void;
  searchable?: boolean; multiple?: boolean; emptyText?: string; compact?: boolean; dense?: boolean; anchored?: boolean; prefix?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const chosen = options.find(({ id }) => id === selected[0])?.label;
  const visible = options.filter(({ label }) => label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  if (anchored && Platform.OS === 'web' && !multiple) return <View style={s.field}>
    {!compact && !prefix && <Text style={s.strong}>{label}</Text>}
    <FilterSelect prefix={prefix} label={label} options={options} value={selected[0]} searchable={searchable} emptyText={emptyText} onChange={onSelect} />
  </View>;
  return <View style={s.field}>
    {!compact && <Text style={s.strong}>{label}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      style={[s.input, dense && s.inputCompact]} onPress={() => setOpen(!open)}>
      <Text style={s.body}>{multiple ? `Đã chọn ${selected.length}` : chosen ?? 'Chọn'} · {open ? '▴' : '▾'}</Text>
    </Pressable>
    {open && <View style={s.card}>
      {searchable && <Field label="Tìm lựa chọn" value={search} onChange={setSearch} />}
      <ScrollView style={s.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {!visible.length && <Text style={s.muted}>{emptyText}</Text>}
        {visible.map(({ id, label }) => <Pressable key={id} accessibilityRole={multiple ? 'checkbox' : 'button'}
          accessibilityState={multiple ? { checked: selected.includes(id) } : { selected: selected.includes(id) }}
          style={[s.input, selected.includes(id) && s.secondary]} onPress={() => {
            onSelect(id);
            if (!multiple) { setOpen(false); setSearch(''); }
          }}><Text style={s.body}>{selected.includes(id) ? '✓ ' : ''}{label}</Text></Pressable>)}
      </ScrollView>
      {multiple && <Action onPress={() => setOpen(false)}>Xong</Action>}
    </View>}
  </View>;
}

export function Feedback({ error, success, loading }: { error?: string; success?: string; loading?: boolean }) {
  return <>{loading && <ActivityIndicator accessibilityLabel="Đang tải" />}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!!success && <Text accessibilityLiveRegion="polite" style={s.success}>{success}</Text>}
  </>;
}

type Scope = { branches: Branch[]; branch: Branch; isAdmin: boolean; reloadScope: () => Promise<boolean>; selectBranch: (id: string) => void };
function BranchWorkspace({ title, compact, initialBranch, catalog, children }: { catalog?: boolean; title: string; compact: boolean; initialBranch?: string; children: (scope: Scope) => ReactNode }) {
  const { profile } = useSession();
  const role = profile?.role ?? 'EMPLOYEE';
  const load = useCallback(() => managementBranches(role), [role]);
  const { data, error, loading, refresh } = useSchedulingData(load);
  const [selection, setSelection] = useState(initialBranch ?? '');
  const allowed = data ?? [];
  const branch = allowed.find(({ id }) => id === scopedBranchId(role, allowed.map((item) => item.id), selection));
  if (catalog && branch) return <>
    {children({ branch, branches: allowed, isAdmin: role === 'ADMIN', reloadScope: refresh, selectBranch: setSelection })}
  </>;
  return <SafeAreaView style={s.safe}>
    <KeyboardAvoidingView style={s.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, compact && s.mobileContent]}>
        {catalog ? null : compact ? (!branch && <ScheduleHeader title={title} />) : title === 'Lịch làm việc' && branch ? null : <>
          <View style={s.row}>
            <Link href="/dashboard" style={s.strong}>Tổng quan</Link>
            {title !== 'Quản lý ca làm' && <Link href="./shifts" style={s.strong}>Quản lý ca làm</Link>}
            {title !== 'Lịch làm việc' && <Link href="./schedules" style={s.strong}>Lịch làm việc</Link>}
          </View>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
        </>}
        <Feedback error={error} loading={loading && !data} />
        {branch ? <>
          {!compact && title !== 'Lịch làm việc' && (role === 'ADMIN' ? <Choices anchored label="Chi nhánh" options={allowed.map(branchOption)} selected={[branch.id]} onSelect={setSelection} /> :
            <Text style={s.subtitle}>{branch.name}</Text>)}
          {children({ branch, branches: allowed, isAdmin: role === 'ADMIN', reloadScope: refresh, selectBranch: setSelection })}
        </> : !loading && <>
          {!error && <Text style={s.muted}>Không có chi nhánh được phép quản lý.</Text>}
          <Action onPress={() => void refresh()}>Làm mới quyền quản lý</Action>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function SchedulingWorkspace({ title, compact = false, initialBranch, catalog, children }: { catalog?: boolean; title: string; compact?: boolean; initialBranch?: string; children: (scope: Scope) => ReactNode }) {
  const { session, profile } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    {session && profile?.id === session.user.id && <BranchWorkspace key={session.user.id + profile.role} title={title} compact={compact} catalog={catalog} initialBranch={initialBranch}>{children}</BranchWorkspace>}
  </ProtectedScreen>;
}
