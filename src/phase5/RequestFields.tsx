import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Option } from '@/src/components/scheduling/Workspace';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';

export function RequestField({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <View style={s.fieldGroup}>
    <Text style={s.label}>{label}{required && <Text style={s.required}> *</Text>}</Text>
    {children}
  </View>;
}

export function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return <RequestField label={label}><View style={[s.field, s.readonly]}>
    <Text style={s.fieldText}>{value}</Text>
  </View></RequestField>;
}

export function RequestSelect({ label, value, options, onChange, required, disabled, empty = 'Không có lựa chọn phù hợp' }: {
  label: string; value: string; options: Option[]; onChange: (id: string) => void;
  required?: boolean; disabled?: boolean; empty?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.id === value);
  return <RequestField label={label} required={required}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: selected?.label }}
      accessibilityState={{ expanded: open && !disabled, disabled }} disabled={disabled}
      style={[s.field, s.fieldRow, disabled && s.disabled]} onPress={() => setOpen(!open)}>
      <Text style={[selected ? s.fieldText : s.placeholder, s.grow]}>{selected?.label ?? (options.length ? 'Chọn ' + label.toLowerCase() : empty)}</Text>
      <Text style={s.placeholder}>{open && !disabled ? '⌃' : '⌄'}</Text>
    </Pressable>
    {open && !disabled && (options.length > 0 || !!value) && <View style={s.dropdown}>
      {(required ? options : [{ id: '', label: 'Không chọn' }, ...options]).map(option =>
        <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: option.id === value }}
          style={[s.choice, option.id === value && s.selected]} onPress={() => { onChange(option.id); setOpen(false); }}>
          <Text style={s.fieldText}>{option.label}</Text>
        </Pressable>)}
    </View>}
  </RequestField>;
}

export type PickerProps = {
  label: string; mode: 'date' | 'time'; value: string; fallback: string; onChange: (value: string) => void;
  min?: string; max?: string; required?: boolean;
};

export const displayRequestDate = (date: string) => date.split('-').reverse().join('/');
