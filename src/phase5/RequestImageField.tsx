import { useRef, useState } from 'react';
import { CameraView } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Image, Platform, Text, View } from 'react-native';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { RequestField } from './RequestFields';
import { prepareRequestImage, type RequestImage } from './requestAttachments';

export function RequestImageField({ value, onChange, disabled }: {
  value?: RequestImage; onChange: (image: RequestImage | undefined) => void; disabled: boolean;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const picking = useRef(false);
  const webCamera = useRef<CameraView>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);

  function closeCamera() {
    setCameraReady(false);
    setCameraOpen(false);
  }

  async function captureWebImage() {
    if (picking.current || !webCamera.current) return;
    picking.current = true;
    setBusy(true);
    setError('');
    try {
      const picture = await webCamera.current.takePictureAsync({ quality: 0.65 });
      const image = await prepareRequestImage(picture);
      onChange(image);
      closeCamera();
    } catch {
      setError('Không thể chụp ảnh. Vui lòng thử lại hoặc chọn ảnh từ thiết bị.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  async function choose(camera: boolean) {
    if (picking.current) return;
    if (camera && Platform.OS === 'web') {
      setError('');
      setCameraOpen(true);
      return;
    }
    closeCamera();
    picking.current = true;
    setBusy(true);
    setError('');
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setError('Cần quyền truy cập camera để chụp ảnh.');
        return;
      }
      const config: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'], quality: 0.8, cameraType: ImagePicker.CameraType.back,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result = camera ? await ImagePicker.launchCameraAsync(config) : await ImagePicker.launchImageLibraryAsync(config);
      if (result.canceled) return;
      const image = await prepareRequestImage(result.assets[0]).catch((failure: unknown) => {
        const message = failure instanceof Error && /^(Ảnh phải|Vui lòng chọn ảnh)/.test(failure.message)
          ? failure.message : 'Không thể đọc ảnh đã chọn. Vui lòng thử lại.';
        setError(message);
      });
      if (image) onChange(image);
    } catch {
      setError('Không thể mở camera hoặc thư viện ảnh. Vui lòng thử lại.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  return <RequestField label="Ảnh đính kèm (không bắt buộc)">
    <View style={s.attachment}>
      {value ? <Image accessibilityLabel="Ảnh xem trước" source={{ uri: value.uri }} style={s.preview} resizeMode="contain" />
        : <Text style={s.placeholder}>JPG, PNG hoặc WebP · tối đa 6 MB</Text>}
      {cameraOpen && <CameraView ref={webCamera} facing="back" style={s.preview}
        onCameraReady={() => setCameraReady(true)} onMountError={() => {
          closeCamera();
          setError('Không thể mở camera. Hãy kiểm tra quyền truy cập hoặc chọn ảnh từ thiết bị.');
        }} />}
      <View style={s.attachmentActions}>
        {cameraOpen ? <>
          <Action disabled={disabled || busy || !cameraReady} onPress={() => void captureWebImage()}>Chụp</Action>
          <Action disabled={busy} onPress={closeCamera}>Đóng camera</Action>
        </> : <Action disabled={disabled || busy} onPress={() => void choose(true)}>Chụp ảnh</Action>}
        <Action disabled={disabled || busy} onPress={() => void choose(false)}>Chọn ảnh</Action>
        {value && <Action disabled={disabled || busy} onPress={() => { setError(''); onChange(undefined); }}>Gỡ ảnh</Action>}
      </View>
      <Feedback error={error} loading={busy} />
    </View>
  </RequestField>;
}
