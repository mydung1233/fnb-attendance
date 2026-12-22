import { useState } from 'react';
import { Text } from 'react-native';
import { ProtectedScreen } from '@/src/phase2/access';
import { listDepartments, saveDepartment } from '@/src/phase2/departments';
import type { Department } from '@/src/phase2/types';
import { Action, Field } from '@/src/components/scheduling/Workspace';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { hrm as s } from '@/src/styles/hrm.styles';
import { Catalog, CatalogDialog } from './Catalog';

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

  const close = () => { setDraft(undefined); setDeactivate(undefined); setMessage(''); mutation.clear(); };
  const failure = message || mutation.error;
  return <Catalog title="Bộ phận" numbered columns={['Mã bộ phận', 'Tên bộ phận']} weights={[1.65, 3.2]}
    loading={loading} pending={mutation.pending} error={error || (!draft && !deactivate ? failure : '')}
    success={mutation.success} refresh={refresh} add={() => { close(); setDraft(blank); }}
    rows={(data ?? []).map(item => ({
      id: item.id, name: item.name, active: item.is_active, detail: item.code, cells: [item.code, item.name],
      edit: () => { close(); setDraft(item); },
      toggle: () => {
        close();
        if (item.is_active) setDeactivate(item);
        else void save({ ...item, is_active: true });
      },
    }))}>
    {draft && <CatalogDialog title={draft.id ? 'Chỉnh sửa bộ phận' : 'Thêm bộ phận'} close={close}
      pending={mutation.pending} error={failure}
      footer={<Action kind="primary" disabled={mutation.pending} onPress={() => void save(draft)}>Lưu</Action>}>
      <Field label="Mã bộ phận" value={draft.code} onChange={code => setDraft({ ...draft, code })} />
      <Field label="Tên bộ phận" value={draft.name} onChange={name => setDraft({ ...draft, name })} />
      <Field label="Mô tả (không bắt buộc)" value={draft.description ?? ''} onChange={description => setDraft({ ...draft, description })} multiline />
    </CatalogDialog>}
    {deactivate && <CatalogDialog title={'Ngừng hoạt động ' + deactivate.name + '?'} close={close}
      pending={mutation.pending} error={failure}
      footer={<Action kind="danger" disabled={mutation.pending} onPress={() => void save({ ...deactivate, is_active: false })}>Xác nhận ngừng</Action>}>
      <Text style={s.muted}>Nhân viên và lịch hiện tại vẫn giữ bộ phận. Bộ phận này sẽ không đủ điều kiện cho các phân ca có giới hạn.</Text>
    </CatalogDialog>}
  </Catalog>;
}

export default function DepartmentsScreen() {
  return <ProtectedScreen roles={['ADMIN']}><Catalogue /></ProtectedScreen>;
}
