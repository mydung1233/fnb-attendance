import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Switch, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { useSession } from '@/src/auth/SessionProvider';
import { listBranches, updateBranch } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { reverseGeocodePlace, type PlaceDetails } from '@/src/services/geoapify.service';
import { AddressAutocomplete } from '@/src/components/branches/AddressAutocomplete';
import { BranchMap } from '@/src/components/branches/BranchMap';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { Action } from '@/src/components/scheduling/Workspace';
import { LocationPreview } from '@/src/components/branches/LocationPreview';
import { WifiIpInput } from '@/src/components/branches/WifiIpInput';
import { isFallbackCoordinate, validateBranchDraft, validateWifiConfig } from '@/src/phase2/validation';
import { branchStyles as styles } from '@/src/styles/branches/branchShared.styles';
import { theme } from '@/src/styles/theme';

export default function BranchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BranchDetailForm id={id} close={() => router.canGoBack() ? router.back() : router.replace('/branches')}
    done={() => router.replace({ pathname: '/branches', params: { saved: 'edit' } })} />;
}

export function BranchDetailForm({ id, close, done }: {
  id: string; close: () => void; done: (notice: string) => void;
}) {
  const [failure, setFailure] = useState('');
  const [confirmStatus, setConfirmStatus] = useState<boolean>();
  const [branch, setBranch] = useState<Branch | null>(null);
  const [place, setPlace] = useState<PlaceDetails | null>(null);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { profile } = useSession();
  const load = useCallback(async () => {
    const result = await listBranches();
    if (result.error) { setLoadError(result.error.message); return; }
    const nextBranch = (result.data ?? []).find((item) => item.id === id) as Branch | undefined;
    setLoadError(nextBranch ? null : 'Không tìm thấy chi nhánh.'); setBranch(nextBranch ?? null);
    if (nextBranch && !isFallbackCoordinate(nextBranch.latitude, nextBranch.longitude)) { setPlace({ placeId: nextBranch.id, address: nextBranch.address, latitude: nextBranch.latitude, longitude: nextBranch.longitude }); setLocationConfirmed(true); } else { setPlace(null); setLocationConfirmed(false); }
  }, [id]);
  // The effect synchronizes the screen with the remote branch query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  if (!branch) return <ProtectedScreen roles={['ADMIN', 'MANAGER']}><CatalogDialog title="Chi tiết chi nhánh" close={close}><View style={styles.empty}>{loadError ? <Text style={styles.error}>{loadError}</Text> : <><ActivityIndicator color={theme.colors.action} /><Text style={styles.emptyText}>Đang tải chi nhánh...</Text></>}</View></CatalogDialog></ProtectedScreen>;
  const canEdit = profile?.role === 'ADMIN';
  const selectPlace = (nextPlace: PlaceDetails) => { setPlace(nextPlace); setLocationConfirmed(false); setBranch({ ...branch, address: nextPlace.address, latitude: nextPlace.latitude, longitude: nextPlace.longitude }); };
  const moveMarker = async (latitude: number, longitude: number) => {
    setBranch(current => current ? { ...current, latitude, longitude } : current);
    setLocationConfirmed(false);
    try {
      const nextPlace = await reverseGeocodePlace(latitude, longitude);
      setMapError(null);
      setBranch(current => current ? { ...current, address: nextPlace.address } : current);
      setPlace(nextPlace);
    } catch (error) {
      setMapError(error instanceof Error ? error.message : 'Không thể cập nhật địa chỉ bản đồ.');
    }
  };
  const save = async () => {
    if (!locationConfirmed || !place) { setFailure('Cần xác nhận vị trí. Hãy chọn lại địa chỉ hoặc điều chỉnh marker trước khi lưu.'); return; }
    const validationError = validateBranchDraft({ branchCode: branch.branch_code, name: branch.name, latitude: branch.latitude, longitude: branch.longitude, radiusM: branch.attendance_radius_m }) ?? validateWifiConfig(branch.wifi_public_ipv4 ?? '', branch.wifi_verification_enabled);
    if (validationError) { setFailure(validationError); return; }
    setSaving(true); const result = await updateBranch(branch.id, { name: branch.name.trim(), address: branch.address.trim(), latitude: branch.latitude, longitude: branch.longitude, attendance_radius_m: branch.attendance_radius_m, is_active: branch.is_active, wifi_public_ipv4: branch.wifi_public_ipv4?.trim() || null, wifi_verification_enabled: branch.wifi_verification_enabled }); setSaving(false);
    if (result.error) setFailure(result.error.message);
    else done('Đã lưu thay đổi.');
  };
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    {confirmStatus === undefined && <CatalogDialog title={(canEdit ? 'Sửa chi nhánh · ' : 'Chi tiết chi nhánh · ') + branch.branch_code} width={720}
      close={close} pending={saving} error={failure}
      footer={canEdit && <Action kind="primary" disabled={saving} onPress={() => void save()}>Lưu</Action>}>
    {!canEdit && <Text style={styles.formSection}>{branch.name}</Text>}
    {canEdit ? <>
      <Text style={styles.formSection}>Thông tin chi nhánh</Text>
      <Text style={styles.formLabel}>Tên chi nhánh</Text>
      <TextInput style={styles.formInput} value={branch.name} onChangeText={(name) => setBranch({ ...branch, name })} />
      <Text style={styles.formLabel}>Địa chỉ đã chọn</Text>
      <AddressAutocomplete value={branch.address} onChangeText={(address) => { setBranch({ ...branch, address }); setLocationConfirmed(false); }} onPlaceSelected={selectPlace} />
      <LocationPreview place={place} confirmed={locationConfirmed} />
      <BranchMap branchId={branch.id} branchName={branch.name} locationReady={Boolean(place && place.latitude === branch.latitude && place.longitude === branch.longitude)} locationConfirmed={locationConfirmed} latitude={place ? branch.latitude : null} longitude={place ? branch.longitude : null} radiusM={branch.attendance_radius_m} editable onMarkerMoved={(latitude, longitude) => void moveMarker(latitude, longitude)} onLocationConfirmed={() => setLocationConfirmed(true)} />{!!mapError && <Text style={styles.error}>{mapError}</Text>}<Text style={styles.formLabel}>Latitude / Longitude (tự động)</Text>
      <View style={styles.readOnlyCoordinates}>
      <Text style={styles.readOnlyText}>{locationConfirmed ? `Đã xác nhận vị trí: ${branch.latitude}, ${branch.longitude}` : 'Chưa xác nhận vị trí'}</Text></View>
      <Text style={styles.formSection}>Cấu hình chấm công</Text>
      <Text style={styles.formLabel}>Bán kính chấm công (m)</Text>
      <TextInput style={styles.formInput} value={String(branch.attendance_radius_m)} keyboardType="number-pad" onChangeText={(value) => setBranch({ ...branch, attendance_radius_m: Number(value) })} />
      <WifiIpInput value={branch.wifi_public_ipv4 ?? ''} enabled={branch.wifi_verification_enabled} onChangeText={(wifi_public_ipv4) => setBranch({ ...branch, wifi_public_ipv4 })} onToggle={(wifi_verification_enabled) => setBranch({ ...branch, wifi_verification_enabled })} onError={setWifiError} />{!!wifiError && <Text style={styles.error}>{wifiError}</Text>}
      <View style={styles.switchRow}><Text style={styles.detailText}>{branch.is_active ? 'Đang hoạt động' : 'Đã ngừng hoạt động'}</Text><Switch value={branch.is_active} onValueChange={setConfirmStatus} /></View>
    </> : <><BranchMap branchId={branch.id} branchName={branch.name} locationReady={Boolean(place)} locationConfirmed={locationConfirmed} latitude={place ? branch.latitude : null} longitude={place ? branch.longitude : null} radiusM={branch.attendance_radius_m} /><View style={styles.card}><Text style={styles.detailText}>Địa chỉ: {branch.address}</Text><Text style={styles.detailText}>Tọa độ: {branch.latitude}, {branch.longitude}</Text><Text style={styles.detailText}>Bán kính: {branch.attendance_radius_m} m</Text><Text style={styles.detailText}>Public IPv4: {branch.wifi_verification_enabled ? branch.wifi_public_ipv4 ?? 'Chưa cấu hình' : 'Không yêu cầu xác thực IP'}</Text><Text style={branch.is_active ? styles.activeText : styles.inactiveText}>{branch.is_active ? 'ĐANG HOẠT ĐỘNG' : 'ĐÃ NGỪNG'}</Text></View></>}
    </CatalogDialog>}
    {confirmStatus !== undefined && <CatalogDialog title={confirmStatus ? 'Kích hoạt chi nhánh?' : 'Ngừng hoạt động chi nhánh?'}
      close={() => setConfirmStatus(undefined)}
      footer={<Action kind="primary" onPress={() => { setBranch({ ...branch, is_active: confirmStatus }); setConfirmStatus(undefined); }}>Xác nhận</Action>}>
      <Text style={styles.detailText}>Dữ liệu chi nhánh không bị xóa.</Text>
    </CatalogDialog>}
  </ProtectedScreen>;
}
