import { webPickerStyle } from '@/src/styles/shiftRequest.styles';
import { RequestField, type PickerProps } from './RequestFields';

export function RequestPicker({ label, mode, value, onChange, min, max, required = true }: PickerProps) {
  return <RequestField label={label} required={required}>
    <input aria-label={label} required={required} type={mode} value={value} min={min} max={max}
      style={webPickerStyle} onChange={event => onChange(event.currentTarget.value)} />
  </RequestField>;
}
