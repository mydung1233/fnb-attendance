import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { filterPopoverStyles as s } from '@/src/styles/filterPopover.styles';

export type FilterPopoverProps = {
  label: string;
  caption: string;
  children: (close: () => void) => ReactNode;
  minWidth?: number;
  disabled?: boolean;
};

export function FilterPopover({ label, caption, children, disabled }: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open, disabled }}
      disabled={disabled} onPress={() => setOpen(true)} style={s.trigger}>
      <Text style={s.caption}>{caption}</Text><Text style={s.caption}>⌄</Text>
    </Pressable>
    {open && <Modal visible transparent animationType="fade" onRequestClose={close}>
      <SafeAreaView style={s.overlay}>
        <Pressable style={s.backdrop} accessibilityRole="button" accessibilityLabel="Đóng bộ lọc" onPress={close} />
        <View accessibilityViewIsModal style={s.sheet}>
          <View style={s.heading}><Text style={s.caption}>{label}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng" hitSlop={8} onPress={close}>
              <Text style={s.caption}>✕</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={s.options}>{children(close)}</ScrollView>
        </View>
      </SafeAreaView>
    </Modal>}
  </>;
}
