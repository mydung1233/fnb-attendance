import { Linking, Pressable, Text, View } from 'react-native';
import type { PlaceDetails } from '@/src/services/geoapify.service';
import { branchLocationStyles as styles } from '@/src/styles/branches/locationPreview.styles';

export function LocationPreview({ place, confirmed }: { place: PlaceDetails | null; confirmed: boolean }) {
  if (!place) return <View style={styles.empty}><Text style={styles.emptyText}>Chưa xác nhận vị trí. Hãy chọn một địa chỉ trong danh sách gợi ý.</Text></View>;
  return <View style={styles.card}><Text style={styles.address}>{place.address}</Text><Text style={confirmed ? styles.confirmed : styles.pending}>{confirmed ? 'Đã xác nhận vị trí' : 'Cần xác nhận lại vị trí'}</Text><Text style={styles.coordinates}>GPS: {place.latitude.toFixed(6)}, {place.longitude.toFixed(6)}</Text><Pressable accessibilityRole="button" style={styles.mapButton} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`)}><Text style={styles.mapButtonText}>Mở Google Maps</Text></Pressable><Text style={styles.attribution}>Địa chỉ: Geoapify · Bản đồ: OpenStreetMap</Text></View>;
}
