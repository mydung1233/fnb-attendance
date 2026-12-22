import { readFileSync } from 'node:fs';

const mockSignInWithPassword = jest.fn();
const mockUpdateUser = jest.fn();
const mockListAvatars = jest.fn();
const mockUpload = jest.fn();
const mockRemove = jest.fn();
const mockGetPublicUrl = jest.fn();
const mockRpc = jest.fn();

jest.mock('expo-file-system', () => ({
  File: class MockFile {
    size = 0;
    async arrayBuffer() {
      return new ArrayBuffer(0);
    }
  },
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

jest.mock('@/src/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    },
    storage: {
      from: () => ({
        list: mockListAvatars,
        upload: (...args: unknown[]) => mockUpload(...args),
        remove: (...args: unknown[]) => mockRemove(...args),
        getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
      }),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

jest.mock('@/src/phase2/service', () => ({
  listBranches: jest.fn(),
  listEmployees: jest.fn(),
}));

import {
  changeOwnPassword,
  extractAvatarUrl,
  prepareAvatarImage,
  readEmployeeAvatar,
  removeUserAvatar,
  uploadUserAvatar,
  validatePasswordChange,
} from '@/src/auth/accountService';
import { bulkCreateSchedules, createSchedule, resolveBranchActorLabels } from '@/src/phase3/service';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('accountService password & avatar', () => {
  it('validates password rules and checks current password before updating', async () => {
    expect(validatePasswordChange('', 'Abcdef12', 'Abcdef12')).toContain('hiện tại');
    expect(validatePasswordChange('OldPass1', 'short1', 'short1')).toContain('8 đến 128');
    expect(validatePasswordChange('OldPass1', 'onlyletters', 'onlyletters')).toContain('chữ cái và chữ số');
    expect(validatePasswordChange('OldPass1', 'OldPass1', 'OldPass1')).toContain('khác');
    expect(validatePasswordChange('OldPass1', 'NewPass1', 'NewPass2')).toContain('không khớp');
    expect(validatePasswordChange('OldPass1', 'NewPass1', 'NewPass1')).toBeNull();

    mockSignInWithPassword.mockResolvedValueOnce({ data: null, error: { message: 'Invalid login' } });
    await expect(changeOwnPassword('user@fnb.local', 'Wrong123', 'NewPass1')).rejects.toThrow('Mật khẩu hiện tại');
    expect(mockUpdateUser).not.toHaveBeenCalled();

    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
    mockUpdateUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
    await expect(changeOwnPassword('user@fnb.local', 'OldPass1', 'NewPass1')).resolves.toBeUndefined();
    expect(mockSignInWithPassword).toHaveBeenCalledWith({ email: 'user@fnb.local', password: 'OldPass1' });
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'NewPass1' });
  });

  it('resolves only the newest avatar in a single employee folder and handles replacement and removal', async () => {
    const uid = '11111111-2222-4333-8444-555555555555';
    await expect(readEmployeeAvatar('')).resolves.toBeUndefined();
    await expect(readEmployeeAvatar('../' + uid)).resolves.toBeUndefined();
    expect(mockListAvatars).not.toHaveBeenCalled();
    for (const key of ['one-a', 'two-b']) {
      mockListAvatars.mockResolvedValueOnce({ data: [{ name: key }], error: null });
      mockGetPublicUrl.mockReturnValueOnce({ data: { publicUrl: key } });
      await expect(readEmployeeAvatar(uid)).resolves.toBe(key);
      expect(mockListAvatars).toHaveBeenLastCalledWith(uid, { limit: 1, sortBy: { column: 'created_at', order: 'desc' } });
      expect(mockGetPublicUrl).toHaveBeenLastCalledWith(uid + '/' + key);
    }
    mockListAvatars.mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'unavailable' } });
    await expect(readEmployeeAvatar(uid)).resolves.toBeUndefined();
    await expect(readEmployeeAvatar(uid)).resolves.toBeUndefined();
    expect(mockGetPublicUrl).toHaveBeenCalledTimes(2);
  });

  it('validates avatar image size and magic bytes, uploads, cleans up old avatar, and handles missing bucket', async () => {
    expect(extractAvatarUrl({ user_metadata: { avatar_url: 'https://cdn.example.com/a.jpg' } })).toBe('https://cdn.example.com/a.jpg');
    expect(extractAvatarUrl({ user_metadata: { avatar_url: 'http://insecure.local/a.jpg' } })).toBeUndefined();

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).buffer;
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).buffer;
    const webpBytes = new TextEncoder().encode('RIFF1234WEBP').buffer;
    const badBytes = new TextEncoder().encode('GIF89a123456').buffer;

    await expect(prepareAvatarImage({
      uri: 'blob:1',
      file: { size: 12, arrayBuffer: async () => jpegBytes } as unknown as File,
    })).resolves.toMatchObject({ contentType: 'image/jpeg' });
    await expect(prepareAvatarImage({
      uri: 'blob:2',
      file: { size: 12, arrayBuffer: async () => pngBytes } as unknown as File,
    })).resolves.toMatchObject({ contentType: 'image/png' });
    await expect(prepareAvatarImage({
      uri: 'blob:3',
      file: { size: 12, arrayBuffer: async () => webpBytes } as unknown as File,
    })).resolves.toMatchObject({ contentType: 'image/webp' });
    await expect(prepareAvatarImage({
      uri: 'blob:4',
      file: { size: 12, arrayBuffer: async () => badBytes } as unknown as File,
    })).rejects.toThrow('JPG, PNG hoặc WebP');
    await expect(prepareAvatarImage({
      uri: 'blob:5',
      file: { size: 2 * 1024 * 1024 + 1, arrayBuffer: async () => jpegBytes } as unknown as File,
    })).rejects.toThrow('2 MB');

    mockUpload.mockResolvedValueOnce({ error: { statusCode: '404', message: 'Bucket not found' } });
    await expect(uploadUserAvatar('uid-1', { uri: 'blob:1', body: jpegBytes, contentType: 'image/jpeg', key: 'k1' }))
      .rejects.toThrow('chưa được khởi tạo');

    mockUpload.mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValueOnce({ data: { publicUrl: 'https://supa.local/storage/v1/object/public/avatars/uid-1/k2' } });
    mockUpdateUser.mockResolvedValueOnce({ error: null });
    mockRemove.mockResolvedValueOnce({ error: null });

    const uploaded = await uploadUserAvatar(
      'uid-1',
      { uri: 'blob:1', body: jpegBytes, contentType: 'image/jpeg', key: 'k2' },
      'https://supa.local/storage/v1/object/public/avatars/uid-1/oldkey',
    );
    expect(uploaded).toBe('https://supa.local/storage/v1/object/public/avatars/uid-1/k2');
    expect(mockRemove).toHaveBeenCalledWith(['uid-1/oldkey']);

    mockUpdateUser.mockResolvedValueOnce({ error: null });
    mockRemove.mockResolvedValueOnce({ error: null });
    await removeUserAvatar('uid-1', uploaded);
    expect(mockUpdateUser).toHaveBeenLastCalledWith({ data: { avatar_url: null } });
    expect(mockRemove).toHaveBeenLastCalledWith(['uid-1/k2']);
  });
});

describe('scheduling historical labels and atomic template version checks', () => {
  it('resolves branch historical actor labels and falls back gracefully if migration is not applied', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ user_id: 'u-hist', full_name: 'Lê C', employee_code: 'NV09' }],
      error: null,
    });
    const resolved = await resolveBranchActorLabels('branch-1', ['u-hist', 'u-hist']);
    expect(mockRpc).toHaveBeenCalledWith('phase3_branch_actor_labels', {
      p_branch: 'branch-1',
      p_user_ids: ['u-hist'],
    });
    expect(resolved.get('u-hist')).toBe('Lê C · NV09');

    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
    await expect(resolveBranchActorLabels('branch-1', ['u-missing'])).resolves.toEqual(new Map());
  });

  it('uses checked RPCs when expectedShiftVersion is given, surfaces 40001 template changes, and falls back on PGRST202', async () => {
    const input = { branch_id: 'b', employee_id: 'e', shift_id: 's', work_date: '2030-01-05', note: null };
    const entries = [{ employee_id: 'e', work_date: '2030-01-05', note: null }];

    mockRpc.mockResolvedValueOnce({ data: 'sch-checked', error: null });
    await expect(createSchedule(input, '2026-12-11T01:00:00Z')).resolves.toBe('sch-checked');
    expect(mockRpc).toHaveBeenLastCalledWith('phase3_work_schedule_create_checked', {
      requested_branch_id: 'b',
      requested_employee_id: 'e',
      requested_shift_id: 's',
      requested_work_date: '2030-01-05',
      requested_note: null,
      requested_shift_version: '2026-12-11T01:00:00Z',
    });

    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '40001', message: 'Schedule template changed' }, status: 409 });
    await expect(createSchedule(input, '2026-12-11T01:00:00Z')).rejects.toThrow('Mẫu ca đã thay đổi');

    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } })
      .mockResolvedValueOnce({ data: 'sch-legacy', error: null });
    await expect(createSchedule(input, '2026-12-11T01:00:00Z')).resolves.toBe('sch-legacy');

    mockRpc.mockResolvedValueOnce({ data: 1, error: null });
    await expect(bulkCreateSchedules('b', 's', entries, '2026-12-11T01:00:00Z')).resolves.toBe(1);
    expect(mockRpc).toHaveBeenLastCalledWith('phase3_work_schedule_bulk_create_checked', {
      requested_branch_id: 'b',
      requested_shift_id: 's',
      requested_shift_version: '2026-12-11T01:00:00Z',
      requested_entries: entries,
    });
  });
});

describe('Group 2 SQL migration contract', () => {
  it('defines avatars bucket, scoped policies, atomic shift locks, and least-privilege grants', () => {
    const sql = readFileSync('supabase/migrations/202612110001_group2_account_and_scheduling_hardening.sql', 'utf8');
    expect(sql).toContain("values ('avatars', 'avatars', true, 2097152");
    expect(sql).toContain('split_part(name, \'/\', 1) = auth.uid()::text');
    expect(sql).toContain('public.phase3_branch_actor_labels');
    expect(sql).toContain('public.phase3_work_schedule_create_checked');
    expect(sql).toContain('public.phase3_work_schedule_bulk_create_checked');
    expect(sql).toContain('for share');
    expect(sql).toContain("raise exception 'Schedule template changed' using errcode = '40001'");
    expect(sql).toContain('from public, anon, authenticated, service_role');
    expect(sql).toContain('grant execute on function public.phase3_branch_actor_labels(uuid, uuid[]) to authenticated');
  });
});
