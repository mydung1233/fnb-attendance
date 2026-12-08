import { supabase } from '@/src/lib/supabase';

export type PlaceSuggestion = {
  placeId: string;
  primaryText: string;
  secondaryText?: string;
  address: string;
  latitude: number;
  longitude: number;
};
export type PlaceDetails = { placeId: string; address: string; latitude: number; longitude: number };

export async function autocompletePlaces(input: string, options: { province?: string; latitude?: number; longitude?: number } = {}): Promise<PlaceSuggestion[]> {
  const result = await supabase.functions.invoke('admin-places-proxy', { body: { input, ...options } });
  if (result.error) {
    const status = (result.error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new Error('Đã vượt giới hạn tìm kiếm. Vui lòng thử lại sau ít phút.');
    throw new Error(result.error.message || 'Không thể tìm kiếm địa chỉ.');
  }
  return (result.data?.suggestions ?? []) as PlaceSuggestion[];
}

export async function reverseGeocodePlace(latitude: number, longitude: number): Promise<PlaceDetails> {
  const result = await supabase.functions.invoke('admin-places-proxy', { body: { action: 'reverse', latitude, longitude } });
  if (result.error) throw new Error(result.error.message || 'Không thể cập nhật địa chỉ từ vị trí bản đồ.');
  const address = result.data?.address;
  if (typeof address !== 'string' || !address) throw new Error('Không tìm thấy địa chỉ cho vị trí đã chọn.');
  return { placeId: `map-${latitude}-${longitude}`, address, latitude, longitude };
}
