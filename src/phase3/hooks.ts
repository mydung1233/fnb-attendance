import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import { SchedulingError } from './service';
import { refreshReminders } from '@/src/notifications/signals';

function useSchedulingRequest<T>(load: () => Promise<T>, automatic: boolean) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await load();
      if (request !== sequence.current) return false;
      setData(result);
      return true;
    } catch (failure) {
      if (request === sequence.current) {
        setData(undefined);
        setError(failure instanceof SchedulingError ? failure.message : 'Không thể tải dữ liệu. Hãy thử làm mới.');
      }
      return false;
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    const timer = automatic ? setTimeout(() => void refresh(), 0) : undefined;
    return () => { clearTimeout(timer); sequence.current += 1; };
  }, [automatic, refresh]);
  const clear = useCallback(() => {
    sequence.current += 1;
    setData(undefined);
    setError('');
    setLoading(true);
  }, []);
  return { data, loading, error, refresh, clear };
}

export function useSchedulingData<T>(load: () => Promise<T>) {
  const { data, loading, error, refresh } = useSchedulingRequest(load, true);
  return { data, loading, error, refresh };
}

export function useScheduleClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 15_000);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') tick(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);
  return now;
}

export function useFocusedScheduleData<T>(load: () => Promise<T>) {
  const result = useSchedulingRequest(load, false);
  const { clear, refresh } = result;
  useFocusEffect(useCallback(() => {
    const timer = setTimeout(() => void refresh(), 0);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        clear();
        void refresh();
      }
    });
    return () => { clearTimeout(timer); subscription.remove(); clear(); };
  }, [clear, refresh]));
  return result;
}

export function useSchedulingMutation(refresh: () => Promise<boolean>) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  async function submit(action: () => Promise<unknown>, message: string, entryLabel?: (id: string) => string) {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setError('');
    setSuccess('');
    try {
      await action();
      refreshReminders();
      setSuccess(message);
      await refresh();
      return true;
    } catch (failure) {
      if (failure instanceof SchedulingError) {
        const { entry } = failure;
        const label = entry && entryLabel?.(entry.employee_id);
        let message = failure.message;
        if (label && entry) message += ` ${label} · ${entry.work_date}.`;
        if (failure.concurrent) await refresh();
        if (failure.uncertain) {
          const refreshed = await refresh();
          message += refreshed ? ' Dữ liệu đang xem đã được làm mới. Kiểm tra chi nhánh và ngày đã gửi trước khi thử lại.' :
            ' Làm mới dữ liệu thành công trước khi thử lại.';
        }
        setError(message);
      } else {
        setError('Không thể xác nhận kết quả. Làm mới dữ liệu trước khi thử lại.');
        await refresh();
      }
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return { submit, pending, error, success, clear: () => { setError(''); setSuccess(''); } };
}
