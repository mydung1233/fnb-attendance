import { Pressable, StyleSheet } from 'react-native';
import { Icon, type IconName } from '@/src/hrm/UI';
import { theme } from '@/src/styles/theme';

const c = theme.colors;

export function ToolIcon({ label, icon, disabled, onPress }: {
  label: string; icon: IconName; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed, hovered }) => [styles.icon, !disabled && (pressed || hovered) && styles.tint]}>
    <Icon name={icon} size={19} color={disabled ? c.disabled : c.action} />
  </Pressable>;
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: c.white },
  tint: { backgroundColor: c.lightBlue },
});
