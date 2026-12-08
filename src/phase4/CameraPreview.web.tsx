import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { browserCameraStyle } from '@/src/styles/faceCamera.styles';
import type { PreviewHandle, PreviewProps } from './CameraPreview';

// Web previews hold only a data URI in memory.
export function discardCameraPicture() {}

export const CameraPreview = forwardRef<PreviewHandle, PreviewProps>(function CameraPreview({ onReady, onError }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    let disposed = false;
    let stream: MediaStream | undefined;
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' } }, audio: false }).then((next) => {
      if (disposed || !element) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = next;
      element.srcObject = next;
    }).catch((error: unknown) => {
      if (!disposed) onError(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    });
    return () => {
      disposed = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (element) element.srcObject = null;
    };
  }, [onError]);

  useImperativeHandle(ref, () => ({
    async take() {
      const source = video.current;
      if (!source?.videoWidth || !source.videoHeight) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 960 / Math.max(source.videoWidth, source.videoHeight));
      canvas.width = Math.round(source.videoWidth * scale);
      canvas.height = Math.round(source.videoHeight * scale);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      return { uri: canvas.toDataURL('image/jpeg', 0.75) };
    },
  }), []);

  return <video ref={video} autoPlay playsInline muted aria-label="Camera trước"
    style={browserCameraStyle} onPlaying={onReady} />;
});
