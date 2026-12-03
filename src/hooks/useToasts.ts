import { useCallback, useEffect, useRef, useState } from 'react';
import { ToastMessage } from '../types/neuralTrack';
import { createId } from '../lib/id';

export function useToasts(durationMs = 3200) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastMessage['tone'] = 'primary') => {
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      const timerId = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      timersRef.current.set(id, timerId);
    },
    [durationMs]
  );

  return { toasts, pushToast };
}
