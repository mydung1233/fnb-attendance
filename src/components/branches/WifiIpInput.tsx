import { useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import * as Network from 'expo-network';
import { getCurrentPublicIpv4 } from '@/src/services/network.service';
import { isPublicIpv4 } from '@/src/phase2/validation';
import { wifiIpStyles as styles } from '@/src/styles/branches/wifiIpInput.styles';
import { theme } from '@/src/styles/theme';

type Props = { value: string; enabled: boolean; onChangeText: (value: string) => void; onToggle: (value: boolean) => void; onError: (message: string | null) => void };

export function WifiIpInput({ value, enabled, onChangeText, onToggle, onError }: Props) {
  const [loading, setLoading] = useState(false);
  const networkState = Network.useNetworkState();
  const isWeb = Platform.OS === 'web';
  const isWifi = networkState.type === Network.NetworkStateType.WIFI && networkState.isConnected === true;
  const isCellular = networkState.type === Network.NetworkStateType.CELLULAR;
  const isOffline = networkState.type === Network.NetworkStateType.NONE || networkState.isConnected === false;
  const isUnknown = !isWifi && !isCellular && !isOffline;
  const connectionLabel = isWifi ? 'Đang kết nối Wi-Fi' : isCellular ? 'Đang dùng mạng di động 4G/5G' : isOffline ? 'Không có kết nối mạng' : 'Chưa xác định loại kết nối';
  const canDetect = isWeb ? !isCellular && !isOffline : isWifi;
  const manualIpInvalid = value.trim().length > 0 && !isPublicIpv4(value);

  const detect = async () => {
    Keyboard.dismiss();
    setLoading(true);
    onError(null);
    onChangeText('');
    try {
      onChangeText(await getCurrentPublicIpv4({ allowUnknownNetwork: isWeb }));
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Không thể lấy Public IPv4.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{isWeb ? 'Public IPv4 hiện tại' : 'Public IPv4 của Wi-Fi'}</Text>
      <Text style={styles.help}>
        {isWeb
          ? 'ADMIN nên kết nối mạng công ty trước khi lấy IP. Trình duyệt không được coi là bằng chứng đã xác minh Wi-Fi.'
          : 'Chỉ tự động lấy IP khi thiết bị đang ở Wi-Fi; không sử dụng IP nội bộ, 4G/5G, MAC hoặc SSID.'}
      </Text>
      <Text style={[styles.connection, isWifi ? styles.connectionWifi : styles.connectionOther]}>{connectionLabel}</Text>
      {isWeb && isUnknown && <Text style={styles.webHint}>Không xác định được loại mạng; có thể thử lấy IP hiện tại hoặc nhập thủ công.</Text>}
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder="Nhập Public IPv4 thật của công ty"
          keyboardType="numbers-and-punctuation"
          autoCapitalize="none"
        />
        <Pressable
          accessibilityRole="button"
          style={[styles.detectButton, !canDetect && styles.detectButtonDisabled]}
          disabled={loading || !canDetect}
          onPress={() => void detect()}
        >
          {loading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.detectText}>{isWeb ? 'Lấy IP hiện tại' : 'Lấy IP Wi-Fi'}</Text>}
        </Pressable>
      </View>
      {manualIpInvalid && <Text style={styles.inputError}>Chỉ nhận Public IPv4 hợp lệ.</Text>}
      <Pressable accessibilityRole="switch" style={styles.toggleRow} onPress={() => onToggle(!enabled)}>
        <View style={[styles.checkbox, enabled && styles.checkboxActive]}>{enabled && <Text style={styles.checkboxTick}>✓</Text>}</View>
        <Text style={styles.toggleText}>Yêu cầu xác thực IP khi chấm công</Text>
      </Pressable>
    </View>
  );
}
