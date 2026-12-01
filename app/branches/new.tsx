import { useState } from 'react';
import { Alert, Button, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { createBranch } from '@/src/phase2/service';
import { validateBranchDraft } from '@/src/phase2/validation';

export default function NewBranchScreen() {
  const [form, setForm] = useState({ branch_code: '', name: '', address: '', latitude: '', longitude: '', attendance_radius_m: '100' });
  const [saving, setSaving] = useState(false);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = async () => {
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    const radius = Number(form.attendance_radius_m);
    const validationError = validateBranchDraft({ branchCode: form.branch_code, name: form.name, latitude, longitude, radiusM: radius });
    if (validationError) {
      Alert.alert('Dữ liệu chưa hợp lệ', validationError);
      return;
    }
    setSaving(true);
    const result = await createBranch({ ...form, latitude, longitude, attendance_radius_m: radius });
    setSaving(false);
    if (result.error) Alert.alert('Không thể tạo chi nhánh', result.error.message);
    else router.replace('/branches' as never);
  };
  return <ProtectedScreen roles={['ADMIN']}><View style={styles.screen}>
    <Text style={styles.title}>Thêm chi nhánh</Text>
    {(['branch_code', 'name', 'address', 'latitude', 'longitude', 'attendance_radius_m'] as const).map((key) =>
      <TextInput key={key} style={styles.input} placeholder={key} value={form[key]} onChangeText={(value) => update(key, value)} />)}
    <Button title={saving ? 'Đang lưu...' : 'Lưu'} disabled={saving} onPress={() => void save()} />
  </View></ProtectedScreen>;
}
