import { useState } from 'react';
import { Text, View } from 'react-native';
import { ProtectedScreen } from '@/src/phase2/access';
import { listDepartments, saveDepartment } from '@/src/phase2/departments';
import type { Department } from '@/src/phase2/types';
import { Action, Feedback, Field } from '@/src/components/scheduling/Workspace';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { hrm as s } from '@/src/styles/hrm.styles';
import { HrmPage, Icon } from './UI';

type Draft = Pick<Department, 'code' | 'name' | 'description' | 'is_active'> & { id?: string };
const blank: Draft = { code: '', name: '', description: '', is_active: true };
function Catalogue() {
  const { data, loading, error, refresh } = useFocusedScheduleData(listDepartments);
  const mutation = useSchedulingMutation(refresh);
  const [draft, setDraft] = useState<Draft>();
  const [deactivate, setDeactivate] = useState<Department>();
  const [message, setMessage] = useState('');

  async function save(target: Draft) {
    const code = target.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,32}$/.test(code) || !target.name.trim() || target.name.trim().length > 120 || (target.description?.length ?? 0) > 500) {
      setMessage('Nhập mã 2–32 ký tự chữ, số, gạch nối hoặc gạch dưới, tên tối đa 120 ký tự và mô tả tối đa 500 ký tự.');
      return;
    }
    setMessage('');
    if (await mutation.submit(async () => {
      try { await saveDepartment(target.id, target); }
      catch (failure) {
        if (failure && typeof failure === 'object' && 'code' in failure && failure.code === '23505') {
          setMessage('Mã bộ phận đã được sử dụng.');
        } else setMessage('Không thể lưu bộ phận. Vui lòng thử lại.');
        throw failure;
      }
    }, 'Đã lưu bộ phận.')) {
      setDraft(undefined);
      setDeactivate(undefined);
    }
  }

  return <HrmPage title="Bộ phận">
    <View style={s.wrap}>
      <Action kind="primary" disabled={mutation.pending || !!draft || !!deactivate} onPress={() => { setMessage(''); setDraft(blank); }}>Thêm bộ phận</Action>
      <Action disabled={loading || mutation.pending} onPress={() => void refresh()}>Làm mới</Action>
    </View>
    <Feedback loading={loading || mutation.pending} error={message || mutation.error || error} success={mutation.success} />
    {draft && <View style={s.card}>
      <Text style={s.subtitle}>{draft.id ? 'Chỉnh sửa bộ phận' : 'Thêm bộ phận'}</Text>
      <Field label="Mã bộ phận" value={draft.code} onChange={code => setDraft({ ...draft, code })} />
      <Field label="Tên bộ phận" value={draft.name} onChange={name => setDraft({ ...draft, name })} />
      <Field label="Mô tả (không bắt buộc)" value={draft.description ?? ''} onChange={description => setDraft({ ...draft, description })} multiline />
      <View style={s.wrap}><Action kind="primary" disabled={mutation.pending} onPress={() => void save(draft)}>Lưu bộ phận</Action>
        <Action disabled={mutation.pending} onPress={() => setDraft(undefined)}>Hủy</Action></View>
    </View>}
    {deactivate && <View style={s.card}>
      <Text style={s.subtitle}>Ngừng hoạt động {deactivate.name}?</Text>
      <Text style={s.muted}>Nhân viên và lịch hiện tại vẫn giữ bộ phận. Bộ phận này sẽ không đủ điều kiện cho các phân ca có giới hạn.</Text>
      <View style={s.wrap}><Action kind="danger" disabled={mutation.pending} onPress={() => void save({ ...deactivate, is_active: false })}>Xác nhận ngừng</Action>
        <Action disabled={mutation.pending} onPress={() => setDeactivate(undefined)}>Hủy</Action></View>
    </View>}
    {data?.length === 0 && <View style={s.card}><Text style={s.muted}>Chưa có bộ phận. Thêm bộ phận để bắt đầu phân loại nhân viên.</Text></View>}
    {data?.map(item => <View style={s.card} key={item.id}>
      <View style={s.row}><View style={s.iconTile}><Icon name="people-outline" /></View><View style={s.grow}>
        <Text style={s.subtitle}>{item.name}</Text><Text style={s.muted}>{item.code} · {item.is_active ? 'Đang hoạt động' : 'Đã ngừng'}</Text>
      </View></View>
      {!!item.description && <Text style={s.muted}>{item.description}</Text>}
      <View style={s.wrap}>
        <Action disabled={mutation.pending || !!draft || !!deactivate} onPress={() => { setMessage(''); setDraft(item); }}>Chỉnh sửa</Action>
        <Action disabled={mutation.pending || !!draft || !!deactivate} onPress={() => {
          setMessage('');
          if (item.is_active) setDeactivate(item); else void save({ ...item, is_active: true });
        }}>{item.is_active ? 'Ngừng hoạt động' : 'Kích hoạt'}</Action>
      </View>
    </View>)}
  </HrmPage>;
}

export default function DepartmentsScreen() {
  return <ProtectedScreen roles={['ADMIN']}><Catalogue /></ProtectedScreen>;
}
