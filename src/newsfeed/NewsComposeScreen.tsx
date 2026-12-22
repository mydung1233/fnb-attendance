import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Switch, Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { ProtectedScreen } from '@/src/phase2/access';
import { listDepartments } from '@/src/phase2/departments';
import type { Branch, Department } from '@/src/phase2/types';
import { useSchedulingData } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { useContentWidth } from '@/src/hrm/DashboardUI';
import { RequestField } from '@/src/phase5/RequestFields';
import { RequestImageField } from '@/src/phase5/RequestImageField';
import type { RequestImage } from '@/src/phase5/requestAttachments';
import { newsStyles as s } from '@/src/styles/newsfeed.styles';
import { theme } from '@/src/styles/theme';
import { NewsConfirmation, NewsImage, NewsPage } from './NewsLayout';
import { audiences, categories, cleanNewsUploads, readNews, saveNews, uploadNewsImage, type Audience, type Category, type NewsItem } from './service';

const options = Object.entries(categories).map(([id, value]) => ({ id, label: value.label }));

function Toggle({ label, value, change, disabled }: { label: string; value: boolean; change: (value: boolean) => void; disabled?: boolean }) {
  return <View style={s.switch}><Text style={s.text}>{label}</Text>
    <Switch accessibilityLabel={label} value={value} onValueChange={change} disabled={disabled} trackColor={{ true: theme.colors.action }} />
  </View>;
}

function Form({ uid, admin, item, branches, departments }: {
  uid: string; admin: boolean; item: NewsItem | null; branches: Branch[]; departments: Department[];
}) {
  const wide = useContentWidth() >= 700;
  const [title, setTitle] = useState(item?.title ?? '');
  const [content, setContent] = useState(item?.content ?? '');
  const [category, setCategory] = useState<Category>(item?.category ?? 'NOTICE');
  const [audience, setAudience] = useState<Audience>(item?.audience ?? (admin ? 'SYSTEM' : 'BRANCH'));
  const [branch, setBranch] = useState(item?.branch_id ?? branches.find(option => option.is_active)?.id ?? '');
  const [department, setDepartment] = useState(item?.department_id ?? '');
  const [pinned, setPinned] = useState(item?.pinned ?? false);
  const [important, setImportant] = useState(item?.important ?? false);
  const [notify, setNotify] = useState(item?.notify ?? false);
  const [image, setImage] = useState<RequestImage>();
  const [savedImage, setSavedImage] = useState(item?.image_path ?? null);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const published = item?.status === 'PUBLISHED';
  const validAudience = audience === 'SYSTEM' ? admin : !!branch && (audience !== 'DEPARTMENT' || !!department);
  const draftReady = !!title.trim() && validAudience;
  const publishReady = draftReady && !!content.trim();

  useEffect(() => { void cleanNewsUploads().catch(() => {}); }, []);
  async function save(publish: boolean) {
    if (running.current || !draftReady || (publish && !publishReady)) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      const imagePath = image ? await uploadNewsImage(uid, image) : savedImage;
      await saveNews({ title, content, category, audience, branch_id: audience === 'SYSTEM' ? null : branch,
        department_id: audience === 'DEPARTMENT' ? department : null, image_path: imagePath, pinned, important, notify },
      publish, item ?? undefined);
      if (router.canGoBack()) router.back();
      else router.replace('/newsfeed');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể lưu bài viết.');
      setConfirm(false);
    } finally { setPending(false); running.current = false; }
  }
  return <>
    <View style={[s.card, wide && s.roomy, { gap: 16 }]}>
      <RequestField label="Tiêu đề" required>
        <TextInput accessibilityLabel="Tiêu đề" style={s.field} placeholder="Nhập tiêu đề bài viết" placeholderTextColor={theme.colors.placeholder} value={title} onChangeText={setTitle} maxLength={160} editable={!pending} />
      </RequestField>
      <RequestField label="Nội dung" required>
        <TextInput accessibilityLabel="Nội dung" style={[s.field, s.textarea]} multiline placeholder="Nhập nội dung bài viết" placeholderTextColor={theme.colors.placeholder} value={content}
          onChangeText={setContent} maxLength={12000} editable={!pending} />
      </RequestField>
      <View style={wide ? s.inline : s.stack}>
        <View style={wide && s.fill}>
          <RequestField label="Danh mục" required><FilterSelect label="Danh mục" value={category}
            options={options} disabled={pending} onChange={value => setCategory(value as Category)} /></RequestField>
        </View>
        <View style={wide && s.fill}>
          {published ? <Text style={s.muted}>Đối tượng nhận · {item.audience_label || 'Toàn hệ thống'}</Text> :
            <RequestField label="Đối tượng nhận" required><FilterSelect label="Đối tượng nhận" value={audience}
              options={Object.entries(audiences).filter(([id]) => admin || id !== 'SYSTEM').map(([id, label]) => ({ id, label }))}
              disabled={pending} onChange={value => setAudience(value as Audience)} /></RequestField>}
        </View>
      </View>
      {!published && <>
        {audience !== 'SYSTEM' && <RequestField label="Chi nhánh" required><FilterSelect label="Chi nhánh" value={branch}
          options={branches.filter(option => option.is_active || option.id === item?.branch_id).map(option => ({ id: option.id, label: option.name }))}
          disabled={pending} onChange={setBranch} /></RequestField>}
        {audience === 'DEPARTMENT' && <RequestField label="Bộ phận" required><FilterSelect label="Bộ phận" value={department}
          options={departments.filter(option => option.is_active || option.id === item?.department_id).map(option => ({ id: option.id, label: option.name }))}
          disabled={pending} onChange={setDepartment} /></RequestField>}
      </>}
      {!!savedImage && !image && <View><NewsImage path={savedImage} expandable />
        <Action disabled={pending} onPress={() => setSavedImage(null)}>Gỡ ảnh đã lưu</Action>
      </View>}
      <RequestImageField value={image} onChange={setImage} disabled={pending} />
      <View style={s.divider}>
        <Toggle label="Ghim bài viết" value={pinned} change={setPinned} disabled={pending} />
        <Toggle label="Đánh dấu quan trọng" value={important} change={setImportant} disabled={pending} />
        {!published && <Toggle label="Gửi thông báo đến nhân viên" value={notify} change={setNotify} disabled={pending} />}
      </View>
      <Feedback error={error} loading={pending} />
      <View style={s.footer}>
        <Action disabled={pending} onPress={() => router.canGoBack() ? router.back() : router.replace('/newsfeed')}>Hủy</Action>
        {!published && <Action disabled={pending || !draftReady} onPress={() => void save(false)}>{wide ? 'Lưu bản nháp' : 'Lưu nháp'}</Action>}
        <Action kind="primary" disabled={pending || !publishReady}
          onPress={() => published ? void save(true) : setConfirm(true)}>{published ? 'Lưu chỉnh sửa' : 'Đăng bài'}</Action>
      </View>
    </View>
    {confirm && <NewsConfirmation title="Đăng bài viết" pending={pending} action="Xác nhận đăng"
      description={`${audiences[audience]}${audience === 'SYSTEM' ? '' : ' · ' + (branches.find(option => option.id === branch)?.name ?? '')}${audience === 'DEPARTMENT' ? ' · ' + (departments.find(option => option.id === department)?.name ?? '') : ''}${notify ? ' · Gửi thông báo đến người nhận.' : ''}`}
      onCancel={() => setConfirm(false)} onConfirm={() => void save(true)} />}
  </>;
}

function Compose({ id, uid, role }: { id?: string; uid: string; role: 'ADMIN' | 'MANAGER' }) {
  const result = useSchedulingData(useCallback(async () => {
    const [branches, departments, item] = await Promise.all([managementBranches(role), listDepartments(), id ? readNews(id, true) : null]);
    const authorized = !id || (!!item && item.status !== 'ARCHIVED' &&
      (role === 'ADMIN' || branches.some(branch => branch.id === item.branch_id)));
    return { branches, departments, item, authorized };
  }, [id, role]));
  return <NewsPage title={id ? 'Chỉnh sửa bài viết' : 'Tạo bài viết'}>
    <Feedback loading={result.loading} error={result.error} />
    {!!result.error && <Action onPress={() => void result.refresh()}>Thử lại</Action>}
    {result.data && (result.data.authorized ? <Form uid={uid} admin={role === 'ADMIN'} {...result.data} /> :
      <Text style={s.text}>Bài viết không khả dụng để chỉnh sửa.</Text>)}
  </NewsPage>;
}

export function NewsComposeScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile, session } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>{profile && profile.id === session?.user.id && profile.role !== 'EMPLOYEE' &&
    <Compose key={profile.id + id} uid={profile.id} role={profile.role} id={typeof id === 'string' ? id : undefined} />}</ProtectedScreen>;
}
