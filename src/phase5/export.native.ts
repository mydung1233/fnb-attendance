import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

export async function exportWorkbook(xml: string, month: string) {
  if (!await isAvailableAsync()) throw new Error('Sharing unavailable');
  const file = new File(Paths.cache, `bang-cong-${month}-${Date.now()}.xml`);
  file.write(xml);
  try {
    await shareAsync(file.uri, { mimeType: 'application/xml', UTI: 'public.xml', dialogTitle: 'Chia sẻ bảng công Excel' });
  } finally {
    file.delete();
  }
}
