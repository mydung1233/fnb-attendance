import { forwardRef, useImperativeHandle, useRef } from 'react';
import { CameraView } from 'expo-camera';
import { File } from 'expo-file-system';
import { faceCameraStyles as s } from '@/src/styles/faceCamera.styles';

export type PreviewHandle = { take: () => Promise<{ uri: string } | undefined> };
export type PreviewProps = { onReady: () => void; onError: (kind: 'denied' | 'unavailable') => void };

export function discardCameraPicture(uri: string) {
  if (!uri.startsWith('file://')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The app cache is still temporary if the OS refuses deletion.
  }
}

export const CameraPreview = forwardRef<PreviewHandle, PreviewProps>(function CameraPreview({ onReady, onError }, ref) {
  const camera = useRef<CameraView>(null);
  useImperativeHandle(ref, () => ({
    take: async () => camera.current?.takePictureAsync({ quality: 0.5, shutterSound: false }),
  }), []);
  return <CameraView ref={camera} facing="front" mirror={false} mode="picture" style={s.image}
    onCameraReady={onReady} onMountError={() => onError('unavailable')} />;
});
