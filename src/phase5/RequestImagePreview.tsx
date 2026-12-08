import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { readRequestImage } from './requestAttachments';

export function RequestImagePreview({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const [uri, setUri] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void readRequestImage(path, controller.signal).then(image => {
      if (!controller.signal.aborted) setUri(image);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Không thể tải ảnh đính kèm.');
    });
    return () => controller.abort();
  }, [open, path]);

  return <>
    <Action onPress={() => { setUri(''); setError(''); setOpen(!open); }}>{open ? 'Ẩn ảnh đính kèm' : 'Xem ảnh đính kèm'}</Action>
    {open && <Feedback loading={!uri && !error} error={error} />}
    {open && !!uri && <Image accessibilityLabel="Ảnh đính kèm yêu cầu" source={{ uri }} style={s.preview} resizeMode="contain"
      onError={() => setError('Không thể hiển thị ảnh đính kèm.')} />}
  </>;
}
