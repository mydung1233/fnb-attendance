import { Platform, Pressable, Text } from 'react-native';
import { directory as d } from '@/src/styles/employees/directory.styles';
import { Icon, type IconName } from './UI';

export function EmployeeAction({ label, icon, onPress, disabled }: {
  label: string; icon: IconName; onPress: () => void; disabled?: boolean;
}) {
  const button = <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    onPress={onPress} style={({ pressed, hovered }) => [d.icon, (pressed || hovered) && d.hover]}>
    <Icon name={icon} size={19} />
  </Pressable>;
  return Platform.OS === 'web' ? <div title={label}>{button}</div> : button;
}

export function EmploymentStatus({ active }: { active: boolean }) {
  return <Text style={active ? d.active : d.inactive}>{active ? 'Đang làm việc' : 'Đã ngừng'}</Text>;
}
