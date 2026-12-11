import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { autocompletePlaces, type PlaceDetails, type PlaceSuggestion } from '@/src/services/geoapify.service';
import { branchAutocompleteStyles as styles } from '@/src/styles/branches/addressAutocomplete.styles';
import { theme } from '@/src/styles/theme';

type Props = { value: string; onChangeText: (value: string) => void; onPlaceSelected: (place: PlaceDetails) => void; disabled?: boolean };

export function AddressAutocomplete({ value, onChangeText, onPlaceSelected, disabled }: Props) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [province, setProvince] = useState('');
  const locationBias = useRef<{ latitude: number; longitude: number } | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (debounceTimer.current) clearTimeout(debounceTimer.current); }, []);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => { locationBias.current = { latitude: position.coords.latitude, longitude: position.coords.longitude }; }, () => undefined, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 3_000 });
  }, []);

  const search = (input: string) => {
    onChangeText(input);
    setError(null);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (input.trim().length < 3) { setSuggestions([]); return; }
    debounceTimer.current = setTimeout(() => {
      setLoading(true);
      void autocompletePlaces(input.trim(), { province: province.trim() || undefined, ...locationBias.current }).then(setSuggestions).catch((searchError) => {
        setSuggestions([]);
        setError(searchError instanceof Error ? searchError.message : 'Không thể tìm kiếm địa chỉ.');
      }).finally(() => setLoading(false));
    }, 350);
  };

  const select = (suggestion: PlaceSuggestion) => {
    Keyboard.dismiss();
    setError(null);
    onPlaceSelected({ placeId: suggestion.placeId, address: suggestion.address, latitude: suggestion.latitude, longitude: suggestion.longitude });
    setSuggestions([]);
  };

  return <View style={styles.container}>
    <View style={styles.inputRow}><Text style={styles.icon}>⌕</Text><TextInput accessibilityLabel="Tìm kiếm địa chỉ Việt Nam" style={styles.input} value={value} editable={!disabled} placeholder="Nhập địa chỉ tại Việt Nam" placeholderTextColor={theme.colors.placeholder} onChangeText={search} /></View>
    <TextInput accessibilityLabel="Ưu tiên tỉnh hoặc thành phố" style={styles.provinceInput} value={province} editable={!disabled} placeholder="Ưu tiên tỉnh/thành phố (không bắt buộc)" placeholderTextColor={theme.colors.placeholder} onChangeText={setProvince} />
    {loading && <ActivityIndicator style={styles.loading} color={theme.colors.action} />}
    {!!error && <Text style={styles.error}>{error}</Text>}
    {suggestions.length > 0 && <View style={styles.suggestionList}>{suggestions.map((suggestion, index) => <Pressable accessibilityRole="button" key={`${suggestion.placeId || 'place'}-${suggestion.latitude}-${suggestion.longitude}-${index}`} style={styles.suggestion} onPress={() => select(suggestion)}><Text style={styles.primaryText}>{suggestion.primaryText}</Text>{!!suggestion.secondaryText && <Text style={styles.secondaryText}>{suggestion.secondaryText}</Text>}</Pressable>)}</View>}
  </View>;
}
