import { useCallback, useEffect, useRef, useState } from 'react';
import { SchedulingError } from './service';

export function useSchedulingData<T>(load: () => Promise<T>) {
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
    const timer = setTimeout(() => void refresh(), 0);
    return () => { clearTimeout(timer); sequence.current += 1; };
  }, [refresh]);
  return { data, loading, error, refresh };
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
