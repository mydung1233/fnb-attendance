import { useCallback, useState } from 'react';
import { SheetInbox } from './SheetInbox';
import { router, useLocalSearchParams } from 'expo-router';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppRole } from '@/src/auth/rbac';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { businessDate } from '@/src/phase3/dates';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { decideRequest, listRequests, loadLabels, respondToRequest } from './service';
import { requestKinds, requestLabels } from './requestPolicy';
import { Icon } from '@/src/hrm/UI';
import { hrm } from '@/src/styles/hrm.styles';
import { RequestDetailContent, requestInstant } from './RequestDetailContent';
import { compactRequestTime, RequestBadge, RequestDialog, RequestSummary, RequestTable, d, requestName, shiftDescription } from './RequestDashboard';
import { SuccessToast } from '@/src/components/scheduling/AssignmentToast';
import { desktopMinWidth } from '@/src/styles/workspace.styles';
import { theme } from '@/src/styles/theme';
import { RequestPicker } from './RequestPicker';
import { RequestSelect } from './RequestFields';
import { supplementalLabels, supplementalTitle } from './supplementalAttendance';
import { FaceEnrollmentReview, useEnrollmentQueue } from '@/src/phase4/FaceEnrollmentReview';

const c = theme.colors;

function CreateRequestSheet({ visible, close }: { visible: boolean; close: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={local.sheetBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng menu tạo yêu cầu" style={local.sheetDismiss} onPress={close} />
        <SafeAreaView edges={['bottom']} style={local.sheet}>
          <View style={local.sheetHeader}>
            <Text accessibilityRole="header" style={local.sheetTitle}>Tạo yêu cầu</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng" style={local.iconBtn} onPress={close}>
              <Icon name="close" size={20} color={c.ink} />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [local.sheetItem, pressed && local.sheetPressed]}
            onPress={() => { close(); router.push('/my-schedule'); }}
          >
            <View style={local.sheetIcon}><Icon name="calendar-outline" size={20} color={c.action} /></View>
            <View style={hrm.grow}>
              <Text style={local.sheetItemTitle}>Tạo yêu cầu từ ca làm</Text>
              <Text style={local.sheetItemSub}>Xin nghỉ, đi muộn, về sớm, đổi ca, nhờ làm thay</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={c.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [local.sheetItem, pressed && local.sheetPressed]}
            onPress={() => { close(); router.push('/supplemental-attendance'); }}
          >
            <View style={local.sheetIcon}><Icon name="time-outline" size={20} color={c.action} /></View>
            <View style={hrm.grow}>
              <Text style={local.sheetItemTitle}>{supplementalTitle}</Text>
              <Text style={local.sheetItemSub}>Quên check-in/check-out, điều chỉnh giờ hoặc tăng ca</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={c.muted} />
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function RejectButton({ disabled, onPress }: { disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [local.rejectBtn, disabled && local.disabled, pressed && !disabled && local.rejectPressed]}
    >
      <Text style={local.rejectText}>Từ chối</Text>
    </Pressable>
  );
}

function ApproveButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [local.approveBtn, disabled && local.disabled, pressed && !disabled && local.approvePressed]}
    >
      <Text style={local.approveText}>{label}</Text>
    </Pressable>
  );
}

export function Requests({ uid, role, detailId, initialType }: { uid: string; role: AppRole; detailId?: string; initialType?: string }) {
  const { sent, feedback } = useLocalSearchParams<{ sent?: string; feedback?: string }>();
  const [tab, setTab] = useState(role === 'EMPLOYEE' ? 'mine' : 'approval');
  const [type, setType] = useState(initialType ?? '');
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const { width } = useWindowDimensions();
  const center = !detailId;
  const table = center && Platform.OS === 'web' && width >= 768;
  const desktop = table && width >= desktopMinWidth;
  const wideDetail = !center && Platform.OS === 'web' && width >= 900;
  const [sentNotice, setSentNotice] = useState(sent === '1');
  const [activeId, setActiveId] = useState('');
  const [createMenu, setCreateMenu] = useState(false);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(!!initialType);
  const [limit, setLimit] = useState(30);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [scheduleChoices, setScheduleChoices] = useState<Record<string, string>>({});
  const [faceReview, setFaceReview] = useState(false);
  const faceQueue = useEnrollmentQueue(center && role === 'ADMIN');

  const load = useCallback(async () => {
    const [requests, labels, branches] = await Promise.all([
      listRequests(undefined, detailId), loadLabels(),
      role === 'MANAGER' ? managementBranches(role) : [],
    ]);
    return { requests, labels, managed: new Set(branches.map(item => item.id)) };
  }, [role, detailId]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const canDecide = (id: string) => role === 'ADMIN' || data?.managed.has(id) === true;
  const canReview = role === 'ADMIN' || !!data?.managed.size;
  const all = data?.requests ?? [];
  const approval = all.filter(row => canDecide(row.branch_id) && row.employee_id !== uid && row.counterpart_id !== uid);
  const pending = approval.filter(row => row.status === 'PENDING' && (!row.counterpart_id || row.counterpart_accepted === true)).length;
  const mine = all.filter(row => row.employee_id === uid || row.counterpart_id === uid);
  const base = detailId ? all.filter(row => row.id === detailId)
    : tab === 'approval' && canReview ? approval : mine;
  const query = search.trim().toLocaleLowerCase();
  const showPeopleSearch = role !== 'EMPLOYEE' && (tab === 'approval' || canReview);
  const branches = [...new Set(base.map(row => row.branch_id))].map(id => ({ id, label: data?.labels.branches.get(id) ?? 'Chi nhánh ' + id.slice(0, 8) }));
  const showBranchFilter = canReview || branches.length > 1;
  const matching = base.filter(row => (!type || type === row.kind) && (!branch || branch === row.branch_id)
    && (!date || businessDate(new Date(row.created_at)) === date)
    && (!showPeopleSearch || !query || [requestName(row, data?.labels), data?.labels.employeeCodes?.get(row.employee_id)]
      .join(' ').toLocaleLowerCase().includes(query)));
  const requests = matching.filter(row => !status || status === row.status);
  const emptyList = !requests.length;
  const active = table && activeId ? base.find(row => row.id === activeId) : undefined;
  const close = () => { if (!mutation.pending) { setActiveId(''); mutation.clear(); } };
  const submit = async (action: () => Promise<unknown>, message: string) => {
    if (await mutation.submit(action, message)) setActiveId('');
  };

  const refreshIcon = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Làm mới"
      disabled={loading || mutation.pending}
      style={({ pressed }) => [local.iconBtn, (loading || mutation.pending) && local.disabled, pressed && local.iconPressed]}
      onPress={() => { void refresh(); if (center && role === 'ADMIN') void faceQueue.refresh(); }}
    >
      <Icon name="refresh-outline" size={20} color={c.navy} />
    </Pressable>
  );

  const renderRequestItem = (row: (typeof requests)[number]) => {
    const typeLabel = row.supplemental_type ? supplementalLabels[row.supplemental_type] : requestLabels[row.kind];
    const showPerson = canReview && (tab === 'approval' || row.employee_id !== uid);
    const branchLabel = data?.labels.branches.get(row.branch_id) ?? 'Chi nhánh';
    const meta = [showPerson ? requestName(row, data?.labels) : '', branchLabel, compactRequestTime(row.created_at)]
      .filter(Boolean).join(' · ');
    return (
      <Pressable
        accessibilityRole="button"
        key={row.id}
        style={({ pressed }) => [local.itemCard, pressed && local.itemPressed]}
        onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: row.id } })}
      >
        <View style={local.itemIcon}>
          <Icon
            size={18}
            color={c.action}
            name={
              row.kind === 'EXCHANGE' || row.kind === 'RESCHEDULE'
                ? 'swap-horizontal-outline'
                : row.kind === 'ADJUSTMENT'
                  ? 'create-outline'
                  : 'document-text-outline'
            }
          />
        </View>
        <View style={hrm.grow}>
          <View style={local.itemTop}>
            <Text numberOfLines={1} style={local.itemTitle}>{typeLabel}</Text>
            <RequestBadge row={row} />
          </View>
          <Text numberOfLines={1} style={local.itemMeta}>{meta}</Text>
          <Text numberOfLines={1} style={local.itemShift}>{shiftDescription(row)}</Text>
        </View>
      </Pressable>
    );
  };

  const renderRequestDetail = (row: (typeof requests)[number]) => {
    const candidates = row.schedule_candidates ?? [];
    const selectedSchedule = candidates.find((item) => item.id === scheduleChoices[row.id]);
    const decide = (approve: boolean) =>
      approve && selectedSchedule
        ? decideRequest(row.id, true, notes[row.id] ?? '', selectedSchedule.id)
        : row.supplemental_type
          ? decideRequest(row.id, approve, notes[row.id] ?? '')
          : decideRequest(row.id, approve);
    const modal = active?.id === row.id;
    const review =
      canDecide(row.branch_id) &&
      row.employee_id !== uid &&
      row.counterpart_id !== uid &&
      row.status === 'PENDING' &&
      (!row.supplemental_type || row.requester_role !== 'MANAGER' || role === 'ADMIN');
    const counterpartAction = row.counterpart_id === uid && row.status === 'PENDING' && row.counterpart_accepted === null;
    const showShiftLink = !!row.schedule_id && (row.employee_id === uid || canDecide(row.branch_id));
    const fields = review && (
      <View style={local.fieldsWrap}>
        {!!candidates.length && (
          <RequestSelect
            label="Ca xác nhận khi duyệt"
            required
            value={selectedSchedule?.id ?? ''}
            options={candidates.map((item) => ({
              id: item.id,
              label: `${item.label} · ${requestInstant(item.start)} – ${requestInstant(item.end)}`,
            }))}
            disabled={mutation.pending}
            onChange={(id) => setScheduleChoices((previous) => ({ ...previous, [row.id]: id }))}
          />
        )}
        {!!row.supplemental_type && (
          <View style={{ gap: 5 }}>
            <Text style={local.fieldLabel}>Ghi chú xử lý</Text>
            <TextInput
              accessibilityLabel="Ghi chú xử lý"
              placeholder="Ghi chú xử lý (không bắt buộc)"
              placeholderTextColor={c.placeholder}
              style={local.noteInput}
              multiline
              maxLength={500}
              editable={!mutation.pending}
              value={notes[row.id] ?? ''}
              onChangeText={(note) => setNotes((previous) => ({ ...previous, [row.id]: note }))}
            />
          </View>
        )}
      </View>
    );
    const actions = (
      <>
        {showShiftLink && (
          <Action
            kind="secondary"
            disabled={modal && mutation.pending}
            onPress={() => {
              if (modal) close();
              router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule_id! } });
            }}
          >
            Xem chi tiết ca
          </Action>
        )}
        {counterpartAction && (
          <>
            <RejectButton disabled={mutation.pending}
              onPress={() => void submit(() => respondToRequest(row.id, false), 'Đã từ chối yêu cầu.')} />
            <ApproveButton label="Đồng ý" disabled={mutation.pending}
              onPress={() => void submit(() => respondToRequest(row.id, true), 'Đã đồng ý. Yêu cầu được chuyển cho quản lý.')} />
          </>
        )}
        {review && (
          <>
            <RejectButton disabled={mutation.pending} onPress={() => void submit(() => decide(false), 'Đã từ chối yêu cầu.')} />
            <ApproveButton
              label="Phê duyệt"
              disabled={mutation.pending || (!!row.counterpart_id && row.counterpart_accepted !== true) || (!!candidates.length && !selectedSchedule)}
              onPress={() => void submit(() => decide(true), 'Đã duyệt yêu cầu.')}
            />
          </>
        )}
      </>
    );
    if (modal && data) return (
      <RequestDialog close={close} pending={mutation.pending} badge={<RequestBadge row={row} />} actions={actions}>
        <RequestDetailContent row={row} uid={uid} labels={data.labels} selected={selectedSchedule} hideBadge />
        {review && <View style={local.actionCard}>
          <Text style={local.actionTitle}>Xử lý yêu cầu</Text>
          {fields}
        </View>}
        <Feedback error={mutation.error || error} loading={mutation.pending} />
      </RequestDialog>
    );
    return (
      <View key={row.id} style={wideDetail ? local.detailSplit : local.detailStack}>
        <View style={wideDetail ? local.detailMain : undefined}>
          <RequestDetailContent row={row} uid={uid} labels={data?.labels} selected={selectedSchedule} />
        </View>
        {(review || counterpartAction || showShiftLink) && (
          <View style={wideDetail ? local.detailSide : undefined}>
            <View style={local.actionCard}>
              <Text style={local.actionTitle}>{review || counterpartAction ? 'Xử lý yêu cầu' : 'Thao tác'}</Text>
              {fields}
              <View style={local.actionRow}>{actions}</View>
            </View>
          </View>
        )}
      </View>
    );
  };

  if (center) {
    if (role === 'ADMIN' && faceReview) {
      return (
        <SafeAreaView edges={['top']} style={local.safe}>
          <ScrollView contentContainerStyle={desktop ? d.page : local.mobilePage} keyboardShouldPersistTaps="handled">
            <ScheduleHeader title="Trung tâm yêu cầu" onBack={() => setFaceReview(false)} />
            <FaceEnrollmentReview queue={faceQueue} />
          </ScrollView>
        </SafeAreaView>
      );
    }
    const success = mutation.success || (sentNotice ? 'Đã gửi yêu cầu.' : '');
    const hasFilter = !!(status || (showPeopleSearch && search) || branch || type || date);
    const clearFilters = () => {
      setSearch('');
      setType('');
      setBranch('');
      setStatus('');
      setDate('');
      setLimit(30);
    };
    const selectFilter = (label: string, options: { id: string; label: string }[], value: string, change: (value: string) => void) => (
      <View style={table && d.control}>
        <Choices
          anchored={table}
          compact={table}
          label={label}
          options={[{ id: '', label: table ? label : 'Tất cả' }, ...options]}
          selected={[value]}
          onSelect={change}
        />
      </View>
    );
    return (
      <SafeAreaView edges={['top']} style={local.safe}>
        <ScrollView contentContainerStyle={desktop ? d.page : local.mobilePage} keyboardShouldPersistTaps="handled">
          {desktop ? (
            <View style={local.desktopHeader}>
              <Text accessibilityRole="header" style={local.desktopTitle}>Trung tâm yêu cầu</Text>
              <View style={local.headerActions}>
                {refreshIcon}
                {role !== 'ADMIN' && (
                  <Pressable accessibilityRole="button" style={({ pressed }) => [local.createBtn, pressed && local.approvePressed]}
                    onPress={() => setCreateMenu(true)}>
                    <Icon name="add" size={18} color={c.white} />
                    <Text style={local.createBtnText}>Tạo yêu cầu</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : (
            <ScheduleHeader title="Trung tâm yêu cầu">
              {refreshIcon}
            </ScheduleHeader>
          )}

          {role !== 'EMPLOYEE' && <SheetInbox key={feedback} uid={uid} admin={role === 'ADMIN'} focus={feedback} />}
          {role === 'ADMIN' && (
            <Pressable accessibilityRole="button" style={({ pressed }) => [local.faceLink, pressed && local.iconPressed]}
              onPress={() => { setFaceReview(true); void faceQueue.refresh(); }}>
              <Icon name="scan-outline" size={21} color={c.action} />
              <Text style={[local.segmentText, { flex: 1, color: c.action }]}>Đăng ký khuôn mặt</Text>
              <Text style={local.segmentText}>{faceQueue.error ? 'Thử lại' : faceQueue.data
                ? faceQueue.data.length + ' chờ duyệt' : 'Đang tải…'}</Text>
              <Icon name="chevron-forward" size={16} color={c.muted} />
            </Pressable>
          )}

          {role !== 'ADMIN' && (canReview || !desktop) && (
            <View style={local.scopeBar}>
              {canReview && (
                <View style={local.segmented}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: tab === 'approval' }}
                    style={[local.segment, tab === 'approval' && local.segmentActive]}
                    onPress={() => { setTab('approval'); setBranch(''); setLimit(30); }}
                  >
                    <Text style={[local.segmentText, tab === 'approval' && local.segmentTextActive]}>
                      Phê duyệt ({pending})
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: tab === 'mine' }}
                    style={[local.segment, tab === 'mine' && local.segmentActive]}
                    onPress={() => { setTab('mine'); setBranch(''); setLimit(30); }}
                  >
                    <Text style={[local.segmentText, tab === 'mine' && local.segmentTextActive]}>
                      Của tôi
                    </Text>
                  </Pressable>
                </View>
              )}
              {!desktop && (
                <Pressable accessibilityRole="button" style={({ pressed }) => [local.createBtn, pressed && local.approvePressed]}
                  onPress={() => setCreateMenu(true)}>
                  <Icon name="add" size={17} color={c.white} />
                  <Text style={local.createBtnText}>Tạo yêu cầu</Text>
                </Pressable>
              )}
            </View>
          )}

          {role === 'ADMIN' && <Text style={local.itemMeta}>Các yêu cầu khác</Text>}
          <RequestSummary rows={matching} wide={desktop} status={status} select={setStatus} />

          <View style={[d.box, local.toolbar, table && d.wrap]}>
            {showPeopleSearch && (
              <View style={[hrm.row, d.input, table && { flexGrow: 2, flexBasis: 220 }]}>
                <Icon name="search-outline" size={17} color={c.muted} />
                <TextInput
                  accessibilityLabel="Tìm nhân viên"
                  placeholder="Tìm tên hoặc mã nhân viên"
                  placeholderTextColor={c.placeholder}
                  value={search}
                  onChangeText={setSearch}
                  style={[hrm.grow, d.text, { height: 36 }]}
                />
              </View>
            )}
            {(table || filters) && (
              <>
                {selectFilter(
                  'Loại yêu cầu',
                  requestKinds.map((id) => ({ id, label: requestLabels[id] })),
                  type,
                  setType,
                )}
                {showBranchFilter && selectFilter('Chi nhánh', branches, branch, setBranch)}
                {table ? (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, font: '13px system-ui', color: c.muted }}>
                    Ngày gửi
                    <input
                      aria-label="Ngày gửi"
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.currentTarget.value)}
                      style={{
                        height: 38,
                        boxSizing: 'border-box',
                        border: '1px solid ' + c.borderStrong,
                        borderRadius: 8,
                        padding: '0 8px',
                        font: 'inherit',
                        color: c.ink,
                        background: c.white,
                      }}
                    />
                  </label>
                ) : (
                  <RequestPicker label="Ngày gửi" mode="date" value={date} fallback={businessDate()} required={false} onChange={setDate} />
                )}
              </>
            )}
            <View style={d.wrap}>
              {!table && (
                <Pressable accessibilityRole="button" style={[local.filterToggle, filters && local.filterToggleActive]}
                  onPress={() => setFilters(!filters)}>
                  <Icon name="options-outline" size={16} color={filters ? c.action : c.ink} />
                  <Text style={[local.filterToggleText, filters && { color: c.action }]}>Bộ lọc</Text>
                </Pressable>
              )}
              {hasFilter && (
                <Pressable accessibilityRole="button" accessibilityLabel="Xóa bộ lọc" style={local.clearBtn} onPress={clearFilters}>
                  <Icon name="close-circle-outline" size={16} color={c.muted} />
                  <Text style={local.clearText}>Xóa lọc</Text>
                </Pressable>
              )}
            </View>
          </View>

          <Feedback error={error || mutation.error} loading={loading} success={Platform.OS !== 'web' ? success : undefined} />
          {data && !loading && emptyList && (
            <View style={local.emptyCard}>
              <Text style={local.itemMeta}>Chưa có yêu cầu phù hợp.</Text>
            </View>
          )}
          {table && data && !emptyList ? (
            <RequestTable
              rows={requests.slice(0, limit)}
              labels={data.labels}
              open={(id) => {
                setSentNotice(false);
                mutation.clear();
                setActiveId(id);
              }}
            />
          ) : (
            <View style={local.list}>{requests.slice(0, limit).map(renderRequestItem)}</View>
          )}
          {limit < requests.length && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
        </ScrollView>
        {active && renderRequestDetail(active)}
        {role !== 'ADMIN' && <CreateRequestSheet visible={createMenu} close={() => setCreateMenu(false)} />}
        {Platform.OS === 'web' && !!success && !active && <SuccessToast message={success} result={success} />}
      </SafeAreaView>
    );
  }

  const detailRow = requests[0];
  const result = mutation.success || (sent === '1' ? 'Đã gửi yêu cầu.' : undefined);
  const toast = !!detailId && Platform.OS === 'web';
  return (
    <SafeAreaView style={local.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={local.detailPage} keyboardShouldPersistTaps="handled">
        <ScheduleHeader title="Chi tiết yêu cầu">
          {detailRow && <RequestBadge row={detailRow} />}
          {refreshIcon}
        </ScheduleHeader>
        <Feedback error={error || mutation.error} loading={loading} success={toast ? undefined : result} />
        {toast && !!result && <SuccessToast message={result} result={result} />}
        {data && !loading && emptyList && (
          <View style={local.emptyCard}>
            <Text style={local.itemMeta}>{detailId ? 'Yêu cầu không khả dụng.' : 'Chưa có yêu cầu phù hợp.'}</Text>
          </View>
        )}
        {requests.slice(0, limit).map(renderRequestDetail)}
        {limit < requests.length && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background },
  mobilePage: { width: '100%', maxWidth: 1100, alignSelf: 'center', padding: 12, paddingBottom: 24, gap: 10 },
  detailPage: { width: '100%', maxWidth: 1140, alignSelf: 'center', padding: 12, paddingBottom: 28, gap: 12 },
  desktopHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  desktopTitle: { color: c.ink, fontSize: 22, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  iconPressed: { backgroundColor: c.surfaceSubtle },
  faceLink: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, backgroundColor: c.white,
    borderWidth: 1, borderColor: c.border, borderRadius: 10 },
  scopeBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  segmented: { flexDirection: 'row', backgroundColor: c.surfaceSubtle, borderRadius: 8, padding: 3, gap: 2, borderWidth: 1, borderColor: c.border },
  segment: { minHeight: 34, paddingHorizontal: 12, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: c.white, ...theme.shadow.card },
  segmentText: { fontSize: 13, fontWeight: '600', color: c.muted },
  segmentTextActive: { color: c.action, fontWeight: '700' },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    minHeight: 38, paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.action,
    marginLeft: 'auto',
  },
  createBtnText: { color: c.white, fontSize: 13, fontWeight: '700' },
  toolbar: { padding: 10, gap: 8 },
  filterToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 10,
    borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.white,
  },
  filterToggleActive: { borderColor: c.action, backgroundColor: c.lightBlue },
  filterToggleText: { fontSize: 13, fontWeight: '600', color: c.ink },
  clearBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 8 },
  clearText: { fontSize: 13, fontWeight: '600', color: c.muted },
  list: { gap: 8 },
  itemCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10,
  },
  itemPressed: { backgroundColor: c.lightBlue, borderColor: c.primaryBorder },
  itemIcon: { width: 34, height: 34, borderRadius: 8, backgroundColor: c.lightBlue, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemTitle: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '700', color: c.ink },
  itemMeta: { fontSize: 12, lineHeight: 17, color: c.muted },
  itemShift: { fontSize: 12, lineHeight: 17, color: c.ink, fontWeight: '500' },
  emptyCard: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 16, alignItems: 'center' },
  detailStack: { gap: 12 },
  detailSplit: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  detailMain: { flex: 1.45, minWidth: 0 },
  detailSide: { flex: 1, minWidth: 300, maxWidth: 420 },
  actionCard: {
    backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12,
    padding: 14, gap: 12,
  },
  actionTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  fieldsWrap: { gap: 10 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: c.ink },
  noteInput: {
    borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, backgroundColor: c.white,
    paddingHorizontal: 12, paddingVertical: 10, minHeight: 88, textAlignVertical: 'top',
    fontSize: 14, color: c.ink,
  },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'flex-end' },
  approveBtn: {
    minHeight: 44, paddingHorizontal: 16, borderRadius: 8, backgroundColor: c.action,
    alignItems: 'center', justifyContent: 'center',
  },
  approvePressed: { backgroundColor: c.actionHover },
  approveText: { color: c.white, fontSize: 14, fontWeight: '700' },
  rejectBtn: {
    minHeight: 44, paddingHorizontal: 16, borderRadius: 8, backgroundColor: c.white,
    borderWidth: 1, borderColor: c.danger, alignItems: 'center', justifyContent: 'center',
  },
  rejectPressed: { backgroundColor: c.dangerSoft },
  rejectText: { color: c.danger, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: c.overlay },
  sheetDismiss: { flex: 1 },
  sheet: { backgroundColor: c.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 8 },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.border,
  },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  sheetPressed: { backgroundColor: c.lightBlue },
  sheetIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: c.lightBlue, alignItems: 'center', justifyContent: 'center' },
  sheetItemTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  sheetItemSub: { fontSize: 12, color: c.muted, lineHeight: 17 },
});
