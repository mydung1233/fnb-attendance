export async function exportWorkbook(xml: string, month: string) {
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = `bang-cong-${month}.xml`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
