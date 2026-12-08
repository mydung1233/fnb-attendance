import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { createBranch } from '@/src/phase2/service';
import { validateBranchDraft, validateWifiConfig } from '@/src/phase2/validation';
import type { PlaceDetails } from '@/src/services/geoapify.service';
import { reverseGeocode } from '@/src/services/geoapify.service';
import { AddressAutocomplete } from '@/src/components/branches/AddressAutocomplete';
import { BranchMap } from '@/src/components/branches/BranchMap';
import { BranchShell } from '@/src/components/branches/BranchShell';
import { LocationPreview } from '@/src/components/branches/LocationPreview';
import { WifiIpInput } from '@/src/components/branches/WifiIpInput';
import { branchFormStyles as styles } from '@/src/styles/branches/branchForm.styles';

export default function NewBranchScreen() {
  const [form, setForm] = useState({ branch_code: '', name: '', address: '', latitude: '', longitude: '', attendance_radius_m: '100', wifi_public_ipv4: '', wifi_verification_enabled: false });
  const [place, setPlace] = useState<PlaceDetails | null>(null);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const update = (key: keyof typeof form, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  const selectPlace = (nextPlace: PlaceDetails) => { setPlace(nextPlace); setLocationConfirmed(false); setForm((current) => ({ ...current, address: nextPlace.address, latitude: String(nextPlace.latitude), longitude: String(nextPlace.longitude) })); };
  const moveMarker = async (latitude: number, longitude: number) => { setForm((current) => ({ ...current, latitude: String(latitude), longitude: String(longitude) })); setLocationConfirmed(false); try { const address = await reverseGeocode(latitude, longitude); setMapError(null); setForm((current) => ({ ...current, address })); setPlace({ placeId: `map-${latitude}-${longitude}`, address, latitude, longitude }); } catch (error) { setMapError(error instanceof Error ? error.message : 'Không thể cập nhật địa chỉ bản đồ.'); } };
  const save = async () => {
    if (!locationConfirmed || !place) { Alert.alert('Cần xác nhận vị trí', 'Hãy tìm và chọn một địa chỉ trước khi lưu.'); return; }
    const latitude = Number(form.latitude); const longitude = Number(form.longitude); const radius = Number(form.attendance_radius_m);
    const validationError = validateBranchDraft({ branchCode: form.branch_code, name: form.name, latitude, longitude, radiusM: radius }) ?? validateWifiConfig(form.wifi_public_ipv4, form.wifi_verification_enabled);
    if (validationError) { Alert.alert('Dữ liệu chưa hợp lệ', validationError); return; }
    setSaving(true);
    const result = await createBranch({ branch_code: form.branch_code.trim(), name: form.name.trim(), address: form.address.trim(), latitude, longitude, attendance_radius_m: radius, wifi_public_ipv4: form.wifi_public_ipv4.trim() || null, wifi_verification_enabled: form.wifi_verification_enabled });
    setSaving(false);
    if (result.error) Alert.alert('Không thể tạo chi nhánh', result.error.message); else { Alert.alert('Đã tạo chi nhánh.'); router.replace('/branches'); }
  };
  return <ProtectedScreen roles={['ADMIN']}><BranchShell title="Thêm chi nhánh"><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    <View style={styles.formHeader}><Text style={styles.eyebrow}>CHI NHÁNH MỚI</Text><Text style={styles.title}>Thêm chi nhánh</Text><Text style={styles.subtitle}>Tìm địa chỉ tại Việt Nam để tự động lấy GPS.</Text></View>
    <Text style={styles.sectionTitle}>Thông tin chi nhánh</Text><Text style={styles.label}>Mã chi nhánh</Text><TextInput style={styles.input} placeholder="HN-01" value={form.branch_code} onChangeText={(value) => update('branch_code', value)} autoCapitalize="characters" /><Text style={styles.label}>Tên chi nhánh</Text><TextInput style={styles.input} placeholder="Chi nhánh trung tâm" value={form.name} onChangeText={(value) => update('name', value)} />
    <Text style={styles.sectionTitle}>Vị trí chi nhánh</Text><Text style={styles.label}>Tìm địa chỉ</Text><AddressAutocomplete value={form.address} onChangeText={(address) => { update('address', address); setLocationConfirmed(false); }} onPlaceSelected={selectPlace} /><LocationPreview place={place} confirmed={locationConfirmed} /><BranchMap canCreateBranchTicket branchName={form.name || 'Chi nhánh mới'} locationReady={Boolean(place && place.latitude === Number(form.latitude) && place.longitude === Number(form.longitude))} locationConfirmed={locationConfirmed} latitude={place ? Number(form.latitude) : null} longitude={place ? Number(form.longitude) : null} radiusM={Number(form.attendance_radius_m) || 100} editable={Boolean(place)} onMarkerMoved={(latitude, longitude) => void moveMarker(latitude, longitude)} onLocationConfirmed={() => setLocationConfirmed(true)} />{!!mapError && <Text style={styles.error}>{mapError}</Text>}<Text style={styles.label}>Latitude / Longitude</Text><View style={styles.readOnlyCoordinates}><Text style={styles.readOnlyText}>{locationConfirmed ? `Đã xác nhận vị trí: ${form.latitude}, ${form.longitude}` : 'Chưa có tọa độ đã xác nhận'}</Text></View>
    <Text style={styles.sectionTitle}>Cấu hình chấm công</Text><Text style={styles.label}>Bán kính chấm công (m)</Text><TextInput style={styles.input} placeholder="100" keyboardType="number-pad" value={form.attendance_radius_m} onChangeText={(value) => update('attendance_radius_m', value)} /><WifiIpInput value={form.wifi_public_ipv4} enabled={form.wifi_verification_enabled} onChangeText={(value) => update('wifi_public_ipv4', value)} onToggle={(value) => update('wifi_verification_enabled', value)} onError={setWifiError} />{!!wifiError && <Text style={styles.error}>{wifiError}</Text>}
    <View style={styles.switchRow}><Text style={styles.detailText}>Trạng thái chi nhánh</Text><Switch value={true} disabled /></View><Pressable accessibilityRole="button" style={[styles.primaryButton, saving && styles.primaryButtonDisabled]} disabled={saving} onPress={() => void save()}><Text style={styles.primaryButtonText}>{saving ? 'Đang lưu...' : 'Tạo chi nhánh'}</Text></Pressable><Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => router.back()}><Text style={styles.secondaryButtonText}>Hủy</Text></Pressable>
  </ScrollView></KeyboardAvoidingView></BranchShell></ProtectedScreen>;
}
