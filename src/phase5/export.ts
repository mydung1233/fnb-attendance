import { workbookMime } from './attendanceWorkbook';

export async function exportWorkbook(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: workbookMime }));
  const download = document.createElement('a');
  download.href = url;
  download.download = filename;
  document.body.appendChild(download);
  try { download.click(); }
  finally {
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
