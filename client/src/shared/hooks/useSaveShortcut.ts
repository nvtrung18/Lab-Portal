import { useEffect, useRef } from 'react';

/** Gọi `onSave` khi bấm Ctrl+S / Cmd+S và chặn hộp thoại lưu trang của trình duyệt. */
export function useSaveShortcut(onSave: () => void, enabled = true) {
  const handler = useRef(onSave);
  handler.current = onSave;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        handler.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
