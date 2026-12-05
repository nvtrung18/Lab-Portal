import { useCallback, useMemo, useState } from 'react';
import type { WebsiteContent } from '../../../../../contracts/website-content';
import { demoContent, withPages } from '../content';

/**
 * Giữ bản nháp đang sửa và bản đã lưu. Chỉ tuần tự hóa khi `content` đổi (không mỗi lần render),
 * và bỏ qua hoàn toàn khi hai bản là cùng một tham chiếu.
 */
export function useWebsiteDraft() {
  const [content, setContent] = useState<WebsiteContent>(() => structuredClone(demoContent));
  const [saved, setSaved] = useState<WebsiteContent>(demoContent);
  const savedJson = useMemo(() => JSON.stringify(saved), [saved]);
  const dirty = useMemo(
    () => content !== saved && JSON.stringify(withPages(content)) !== savedJson,
    [content, saved, savedJson],
  );
  /** Đặt cả bản đang sửa và bản đã lưu theo `next`; bản sửa là bản sao để sửa tại chỗ không làm lệch bản đã lưu. */
  const load = useCallback((next: WebsiteContent) => {
    setSaved(next);
    setContent(structuredClone(next));
  }, []);
  return { content, setContent, dirty, load };
}
