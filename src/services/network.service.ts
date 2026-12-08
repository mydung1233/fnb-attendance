import * as Network from 'expo-network';
import { isPublicIpv4 } from '@/src/phase2/validation';

export type WifiConnectionStatus = { isWifi: boolean; label: string; isUnknown: boolean };

export async function getWifiConnectionStatus(): Promise<WifiConnectionStatus> {
  const state = await Network.getNetworkStateAsync();
  if (state.type === Network.NetworkStateType.WIFI && state.isConnected) return { isWifi: true, label: 'Đang kết nối Wi-Fi', isUnknown: false };
  if (state.type === Network.NetworkStateType.CELLULAR) return { isWifi: false, label: 'Đang dùng mạng di động 4G/5G', isUnknown: false };
  if (state.type === Network.NetworkStateType.NONE || state.isConnected === false) return { isWifi: false, label: 'Không có kết nối mạng', isUnknown: false };
  return { isWifi: false, label: 'Chưa xác định loại kết nối', isUnknown: true };
}

export async function getCurrentPublicIpv4(options: { allowUnknownNetwork?: boolean; signal?: AbortSignal } = {}): Promise<string> {
  const connection = await getWifiConnectionStatus();
  if (!connection.isWifi && !(options.allowUnknownNetwork && connection.isUnknown)) {
    throw new Error('Chỉ tự động lấy Public IPv4 khi thiết bị đang kết nối Wi-Fi.');
  }
  return readPublicIpv4(options.signal);
}

/** Display-only lookup. Attendance submission still uses the Wi-Fi-gated method. */
export async function readPublicIpv4(signal?: AbortSignal): Promise<string> {
  const response = await fetch(`https://api.ipify.org?format=json&_=${Date.now()}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Không thể xác định Public IPv4 hiện tại.');
  const payload = await response.json() as { ip?: string };
  if (!payload.ip || !isPublicIpv4(payload.ip)) throw new Error('Nhà cung cấp mạng không trả về Public IPv4 hợp lệ.');
  return payload.ip;
}
