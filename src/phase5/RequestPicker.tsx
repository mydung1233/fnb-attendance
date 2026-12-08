import { useState } from 'react';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text } from 'react-native';
import { Action } from '@/src/components/scheduling/Workspace';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { displayRequestDate, RequestField, type PickerProps } from './RequestFields';

export function RequestPicker({ label, mode, value, fallback, onChange, min, max, required = true }: PickerProps) {
  const [open, setOpen] = useState(false);
  const asDate = (part: string) => new Date(mode === 'date' ? part + 'T00:00:00Z' : '2000-01-01T' + part + ':00Z');
  return <RequestField label={label} required={required}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      accessibilityValue={{ text: value }} style={[s.field, s.fieldRow]} onPress={() => setOpen(!open)}>
      <Text style={value ? s.fieldText : s.placeholder}>
        {value ? (mode === 'date' ? displayRequestDate(value) : value) : mode === 'date' ? 'Chọn ngày' : 'Chọn giờ'}
      </Text>
      <Text style={s.placeholder}>⌄</Text>
    </Pressable>
    {open && <>
      <DateTimePicker mode={mode} is24Hour timeZoneName="UTC"
        display={Platform.OS === 'ios' ? 'spinner' : 'default'} value={asDate(value || fallback)}
        minimumDate={min ? asDate(min) : undefined} maximumDate={max ? asDate(max) : undefined}
        onDismiss={() => setOpen(false)} onValueChange={(_, date) => {
          onChange(date.toISOString().slice(mode === 'date' ? 0 : 11, mode === 'date' ? 10 : 16));
          if (Platform.OS !== 'ios') setOpen(false);
        }} />
      {Platform.OS === 'ios' && <Action onPress={() => { if (!value) onChange(fallback); setOpen(false); }}>Xong</Action>}
    </>}
  </RequestField>;
}
