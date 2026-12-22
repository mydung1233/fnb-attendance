import { useCallback, useEffect, useState } from 'react';
import { Platform, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { listBranches, updateBranch } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { Catalog, CatalogDialog } from '@/src/hrm/Catalog';
import { Action } from '@/src/components/scheduling/Workspace';
import { NewBranchForm } from './NewBranchScreen';
import { BranchDetailForm } from './BranchDetailScreen';

export default function BranchListScreen() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useSession();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listBranches();
      setError(result.error?.message ?? null);
      setBranches((result.data ?? []) as Branch[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải danh sách chi nhánh.');
      setBranches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // The effect synchronizes the screen with the remote branch query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const [success, setSuccess] = useState(saved === 'new' ? 'Đã tạo chi nhánh.' : saved === 'edit' ? 'Đã lưu thay đổi.' : '');
  const [editor, setEditor] = useState<Branch | 'new'>();
  const [target, setTarget] = useState<Branch>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const admin = profile?.role === 'ADMIN';
  const close = () => { setEditor(undefined); setTarget(undefined); setFailure(''); };
  const done = (notice: string) => { close(); setSuccess(notice); void load(); };
  async function toggleActive(branch: Branch) {
    if (pending) return;
    setPending(true);
    try {
      const result = await updateBranch(branch.id, { is_active: !branch.is_active });
      if (result.error) setFailure(result.error.message);
      else done(branch.is_active ? 'Đã ngừng hoạt động chi nhánh.' : 'Đã kích hoạt chi nhánh.');
    } catch (failure) {
      setFailure(failure instanceof Error ? failure.message : 'Không thể cập nhật chi nhánh.');
    } finally { setPending(false); }
  }

  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    <Catalog title="Chi nhánh" numbered columns={['Mã chi nhánh', 'Tên chi nhánh', 'Địa chỉ']} weights={[1.35, 2, 2.7]}
      refresh={load} loading={loading} error={error} success={success} pending={pending}
      add={admin ? () => {
        setSuccess('');
        if (Platform.OS === 'web') setEditor('new');
        else router.push('/branches/new');
      } : undefined}
      rows={branches.map(branch => ({
        id: branch.id, name: branch.name, detail: [branch.branch_code, branch.address].filter(Boolean).join(' · '),
        cells: [branch.branch_code, branch.name, branch.address || '—'], active: branch.is_active, readOnly: !admin,
        edit: () => {
          setSuccess('');
          if (Platform.OS === 'web') setEditor(branch);
          else router.push(`/branches/${branch.id}`);
        },
        toggle: admin ? () => { setSuccess(''); setTarget(branch); } : undefined,
      }))}>
      {editor === 'new' ? <NewBranchForm close={close} done={done} /> :
        editor && <BranchDetailForm id={editor.id} close={close} done={done} />}
      {target && admin && <CatalogDialog title={target.is_active ? 'Ngừng hoạt động chi nhánh?' : 'Kích hoạt chi nhánh?'}
        close={close} pending={pending} error={failure}
        footer={<Action kind={target.is_active ? 'danger' : 'primary'} disabled={pending} onPress={() => void toggleActive(target)}>Xác nhận</Action>}>
        <Text>{target.name} · Dữ liệu chi nhánh sẽ được giữ nguyên.</Text>
      </CatalogDialog>}
    </Catalog>
  </ProtectedScreen>;
}
