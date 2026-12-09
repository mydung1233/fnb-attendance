import { exportWorkbook } from '@/src/phase5/export.native';

const mockWrite = jest.fn();
const mockDelete = jest.fn();
const mockShare = jest.fn();
const mockAvailable = jest.fn();

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class {
    exists = true;
    create() {}
    delete = mockDelete;
  },
  File: class {
    uri: string;
    constructor(_folder: unknown, filename: string) { this.uri = 'file://cache/' + filename; }
    write = mockWrite;
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockAvailable(),
  shareAsync: (...args: unknown[]) => mockShare(...args),
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));

beforeEach(() => {
  jest.clearAllMocks();
  mockAvailable.mockResolvedValue(true);
  mockShare.mockResolvedValue(undefined);
});

const filename = 'bang-cong-thang-2026-12.xlsx';
const bytes = new Uint8Array([80, 75, 3, 4]);

test('writes binary data and shares the workbook with the native Excel type', async () => {
  await exportWorkbook(bytes, filename);
  expect(mockWrite).toHaveBeenCalledWith(bytes);
  expect(mockShare).toHaveBeenCalledWith('file://cache/' + filename, expect.objectContaining({
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  }));
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

test('handles unavailable sharing and cleans up after a native sharing error', async () => {
  mockAvailable.mockResolvedValueOnce(false);
  await expect(exportWorkbook(bytes, filename)).rejects.toThrow('không hỗ trợ');
  expect(mockWrite).not.toHaveBeenCalled();
  mockShare.mockRejectedValueOnce(new Error('Share failed'));
  await expect(exportWorkbook(bytes, filename)).rejects.toThrow('Share failed');
  expect(mockDelete).toHaveBeenCalledTimes(1);
});
