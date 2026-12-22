import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pressable, Text } from 'react-native';
import { Icon } from '@/src/hrm/UI';
import { theme } from '@/src/styles/theme';

export function AssignmentToast({ result }: { result: object | string }) {
  return <SuccessToast result={result} message="Đã cập nhật phân lịch" />;
}

export function SuccessToast({ result, message }: { result: object | string; message: string }) {
  const [dismissed, setDismissed] = useState<unknown>();
  const c = theme.colors;
  useEffect(() => {
    const timer = setTimeout(() => setDismissed(result), 3000);
    return () => clearTimeout(timer);
  }, [result]);
  if (dismissed === result || typeof document === 'undefined') return null;
  const actions = document.getElementById('hrm-header-actions');
  return createPortal(<div role="status" style={{
    ...(actions ? { position: 'absolute', right: '100%', marginRight: 16, top: '50%', transform: 'translateY(-50%)' } as const
      : { position: 'fixed', right: 12, top: 8 } as const),
    width: 'max-content', maxWidth: 'calc(100vw - 24px)', zIndex: 100,
    display: 'flex', alignItems: 'center', gap: 8, background: c.successSoft,
    borderRadius: 12, padding: '4px 6px 4px 14px', boxShadow: '0 4px 16px rgba(15,23,42,.14)',
  }}>
    <Icon name="checkmark-circle" color={c.success} />
    <Text style={{ color: c.successText, fontWeight: '700' }}>{message}</Text>
    <Pressable accessibilityLabel="Đóng thông báo" accessibilityRole="button" onPress={() => setDismissed(result)}
      style={{ padding: 10 }}><Icon name="close" size={18} color={c.successText} /></Pressable>
  </div>, actions ?? document.body);
}
