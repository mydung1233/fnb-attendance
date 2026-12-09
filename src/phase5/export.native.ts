import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { workbookMime } from './attendanceWorkbook';

export async function exportWorkbook(bytes: Uint8Array, filename: string) {
  if (!await isAvailableAsync()) throw new Error('Thiết bị này không hỗ trợ chia sẻ tệp Excel.');
  const folder = new Directory(Paths.cache, `attendance-export-${Date.now()}`);
  try {
    folder.create();
    const file = new File(folder, filename);
    file.write(bytes);
    await shareAsync(file.uri, { mimeType: workbookMime, UTI: 'org.openxmlformats.spreadsheetml.sheet', dialogTitle: 'Chia sẻ bảng công Excel' });
  } finally {
    try { if (folder.exists) folder.delete(); } catch { /* Cache cleanup must not mask the export result. */ }
  }
}
