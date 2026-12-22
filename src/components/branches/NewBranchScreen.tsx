import { useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { createBranch } from '@/src/phase2/service';
import { validateBranchDraft, validateWifiConfig } from '@/src/phase2/validation';
import { reverseGeocodePlace, type PlaceDetails } from '@/src/services/geoapify.service';
import { AddressAutocomplete } from '@/src/components/branches/AddressAutocomplete';
import { BranchMap } from '@/src/components/branches/BranchMap';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { Action } from '@/src/components/scheduling/Workspace';
import { LocationPreview } from '@/src/components/branches/LocationPreview';
import { WifiIpInput } from '@/src/components/branches/WifiIpInput';
import { branchStyles as styles } from '@/src/styles/branches/branchShared.styles';

export default function NewBranchScreen() {
  return <NewBranchForm close={() => router.canGoBack() ? router.back() : router.replace('/branches')}
    done={() => router.replace({ pathname: '/branches', params: { saved: 'new' } })} />;
}

export function NewBranchForm({ close, done }: {
  close: () => void; done: (notice: string) => void;
}) {
  const [failure, setFailure] = useState('');
  const [form, setForm] = useState({ branch_code: '', name: '', address: '', latitude: '', longitude: '', attendance_radius_m: '100', wifi_public_ipv4: '', wifi_verification_enabled: false });
  const [place, setPlace] = useState<PlaceDetails | null>(null);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const update = (key: keyof typeof form, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  const selectPlace = (nextPlace: PlaceDetails) => { setPlace(nextPlace); setLocationConfirmed(false); setForm((current) => ({ ...current, address: nextPlace.address, latitude: String(nextPlace.latitude), longitude: String(nextPlace.longitude) })); };
  const moveMarker = async (latitude: number, longitude: number) => {
    setForm(current => ({ ...current, latitude: String(latitude), longitude: String(longitude) }));
    setLocationConfirmed(false);
    try {
      const nextPlace = await reverseGeocodePlace(latitude, longitude);
      setMapError(null);
      setForm(current => ({ ...current, address: nextPlace.address }));
      setPlace(nextPlace);
    } catch (error) {
      setMapError(error instanceof Error ? error.message : 'Không thể cập nhật địa chỉ bản đồ.');
    }
  };
  const save = async () => {
    if (!locationConfirmed || !place) { setFailure('Cần xác nhận vị trí. Hãy tìm và chọn một địa chỉ trước khi lưu.'); return; }
    const latitude = Number(form.latitude); const longitude = Number(form.longitude); const radius = Number(form.attendance_radius_m);
    const validationError = validateBranchDraft({ branchCode: form.branch_code, name: form.name, latitude, longitude, radiusM: radius }) ?? validateWifiConfig(form.wifi_public_ipv4, form.wifi_verification_enabled);
    if (validationError) { setFailure(validationError); return; }
    setSaving(true);
    const result = await createBranch({ branch_code: form.branch_code.trim(), name: form.name.trim(), address: form.address.trim(), latitude, longitude, attendance_radius_m: radius, wifi_public_ipv4: form.wifi_public_ipv4.trim() || null, wifi_verification_enabled: form.wifi_verification_enabled });
    setSaving(false);
    if (result.error) setFailure(result.error.message);
    else done('Đã tạo chi nhánh.');
  };
  return <ProtectedScreen roles={['ADMIN']}>
    <CatalogDialog title="Thêm chi nhánh" width={720}
      close={close} pending={saving} error={failure}
      footer={<Action kind="primary" disabled={saving} onPress={() => void save()}>Lưu</Action>}>
    <Text style={styles.formSection}>Thông tin chi nhánh</Text>
      <Text style={styles.formLabel}>Mã chi nhánh</Text>
      <TextInput style={styles.formInput} placeholder="HN-01" value={form.branch_code} onChangeText={(value) => update('branch_code', value)} autoCapitalize="characters" />
      <Text style={styles.formLabel}>Tên chi nhánh</Text>
      <TextInput style={styles.formInput} placeholder="Chi nhánh trung tâm" value={form.name} onChangeText={(value) => update('name', value)} />
    <Text style={styles.formSection}>Vị trí chi nhánh</Text>
      <Text style={styles.formLabel}>Tìm địa chỉ</Text>
      <AddressAutocomplete value={form.address} onChangeText={(address) => { update('address', address); setLocationConfirmed(false); }} onPlaceSelected={selectPlace} />
      <LocationPreview place={place} confirmed={locationConfirmed} />
      <BranchMap canCreateBranchTicket branchName={form.name || 'Chi nhánh mới'} locationReady={Boolean(place && place.latitude === Number(form.latitude) && place.longitude === Number(form.longitude))} locationConfirmed={locationConfirmed} latitude={place ? Number(form.latitude) : null} longitude={place ? Number(form.longitude) : null} radiusM={Number(form.attendance_radius_m) || 100} editable={Boolean(place)} onMarkerMoved={(latitude, longitude) => void moveMarker(latitude, longitude)} onLocationConfirmed={() => setLocationConfirmed(true)} />{!!mapError && <Text style={styles.error}>{mapError}</Text>}<Text style={styles.formLabel}>Latitude / Longitude</Text>
      <View style={styles.readOnlyCoordinates}>
      <Text style={styles.readOnlyText}>{locationConfirmed ? `Đã xác nhận vị trí: ${form.latitude}, ${form.longitude}` : 'Chưa có tọa độ đã xác nhận'}</Text></View>
    <Text style={styles.formSection}>Cấu hình chấm công</Text>
      <Text style={styles.formLabel}>Bán kính chấm công (m)</Text>
      <TextInput style={styles.formInput} placeholder="100" keyboardType="number-pad" value={form.attendance_radius_m} onChangeText={(value) => update('attendance_radius_m', value)} />
      <WifiIpInput value={form.wifi_public_ipv4} enabled={form.wifi_verification_enabled} onChangeText={(value) => update('wifi_public_ipv4', value)} onToggle={(value) => update('wifi_verification_enabled', value)} onError={setWifiError} />{!!wifiError && <Text style={styles.error}>{wifiError}</Text>}
    <View style={styles.switchRow}><Text style={styles.detailText}>Trạng thái chi nhánh</Text><Switch value={true} disabled /></View>
    </CatalogDialog>
  </ProtectedScreen>;
}
