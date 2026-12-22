import { useState } from 'react';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/src/hrm/UI';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { theme } from '@/src/styles/theme';
import { displayRequestDate, RequestField, type PickerProps } from './RequestFields';

export function RequestPicker({ label, mode, value, fallback, onChange, min, max, required = true }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || fallback);
  const asDate = (part: string) => new Date(mode === 'date' ? part + 'T00:00:00Z' : '2000-01-01T' + part + ':00Z');
  const extract = (date: Date) => date.toISOString().slice(mode === 'date' ? 0 : 11, mode === 'date' ? 10 : 16);

  function show() {
    setDraft(value || fallback);
    setOpen(true);
  }

  function confirm() {
    onChange(draft || fallback);
    setOpen(false);
  }

  return <RequestField label={label} required={required}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      accessibilityValue={{ text: value }} style={({ pressed }) => [s.field, s.fieldRow, pressed && s.fieldPressed]} onPress={show}>
      <Text numberOfLines={1} style={[value ? s.fieldText : s.placeholder, s.grow]}>
        {value ? (mode === 'date' ? displayRequestDate(value) : value) : mode === 'date' ? 'DD/MM/YYYY' : 'HH:mm'}
      </Text>
      <Icon name={mode === 'date' ? 'calendar-outline' : 'time-outline'} size={17} color={theme.colors.muted} />
    </Pressable>
    {open && Platform.OS === 'ios' && (
      <Modal visible transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.modalBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ chọn" style={s.modalDismiss} onPress={() => setOpen(false)} />
          <SafeAreaView edges={['bottom']} style={s.modalSheet}>
            <View style={s.modalHeader}>
              <Pressable accessibilityRole="button" style={s.modalAction} onPress={() => setOpen(false)}>
                <Text style={s.modalCancelText}>Hủy</Text>
              </Pressable>
              <Text numberOfLines={1} style={s.modalTitle}>{label}</Text>
              <Pressable accessibilityRole="button" style={s.modalAction} onPress={confirm}>
                <Text style={s.modalDoneText}>Xong</Text>
              </Pressable>
            </View>
            <View style={s.modalPickerWrap}>
              <DateTimePicker
                mode={mode}
                is24Hour
                timeZoneName="UTC"
                display="spinner"
                themeVariant="light"
                textColor={theme.colors.ink}
                value={asDate(draft || fallback)}
                minimumDate={min ? asDate(min) : undefined}
                maximumDate={max ? asDate(max) : undefined}
                onValueChange={(_, date) => setDraft(extract(date))}
                style={s.modalPicker}
              />
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    )}
    {open && Platform.OS !== 'ios' && (
      <DateTimePicker
        mode={mode}
        is24Hour
        timeZoneName="UTC"
        display="default"
        value={asDate(value || fallback)}
        minimumDate={min ? asDate(min) : undefined}
        maximumDate={max ? asDate(max) : undefined}
        onDismiss={() => setOpen(false)}
        onValueChange={(_, date) => {
          onChange(extract(date));
          setOpen(false);
        }}
      />
    )}
  </RequestField>;
}
