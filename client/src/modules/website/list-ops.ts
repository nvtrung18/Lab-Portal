import type { Entity, LocalizedText } from '../../../../contracts/website-content';

export type VisibilityFilter = 'all' | 'visible' | 'hidden' | 'untranslated';

const MAX_ID_LENGTH = 80;

/** Thiếu tiêu đề hoặc mô tả ở một trong hai ngôn ngữ. */
export function isUntranslated(item: Pick<Entity, 'title' | 'description'>): boolean {
  const incomplete = (text: LocalizedText | undefined) => !text?.vi?.trim() || !text?.en?.trim();
  return incomplete(item.title) || incomplete(item.description);
}

/** Lọc theo từ khóa (tiêu đề vi/en) rồi theo trạng thái; giữ nguyên thứ tự. */
export function filterEntities<T extends Entity>(items: T[], query: string, filter: VisibilityFilter): T[] {
  const needle = query.trim().toLocaleLowerCase();
  return items.filter(item => {
    if (needle && !`${item.title.vi} ${item.title.en}`.toLocaleLowerCase().includes(needle)) return false;
    if (filter === 'visible') return item.visible !== false;
    if (filter === 'hidden') return item.visible === false;
    if (filter === 'untranslated') return isUntranslated(item);
    return true;
  });
}

/** Đưa một bản ghi lên đầu hoặc xuống cuối; trả về mảng mới. */
export function moveToEdge<T extends { id: string }>(items: T[], id: string, edge: 'top' | 'bottom'): T[] {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) return items;
  const rest = items.filter(item => item.id !== id);
  return edge === 'top' ? [items[index], ...rest] : [...rest, items[index]];
}

/** Đặt hiển thị/ẩn cho các id chỉ định (id không có trong danh sách bị bỏ qua). */
export function setVisibility<T extends Entity>(items: T[], ids: ReadonlySet<string>, visible: boolean): T[] {
  return items.map(item => ids.has(item.id) ? { ...item, visible } : item);
}

/** Id mới, duy nhất, khớp `[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}`. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  const root = base.slice(0, MAX_ID_LENGTH - 8);
  let candidate = `${root}-copy`;
  for (let suffix = 2; taken.has(candidate); suffix++) candidate = `${root}-copy${suffix}`;
  return candidate;
}

/**
 * Bản sao để chỉnh sửa: id mới, tiêu đề thêm hậu tố, mặc định ẩn để không xuất bản ngoài ý muốn,
 * bỏ liên kết tài khoản/lĩnh vực (server không cho hai bản ghi cùng userId/labId).
 */
export function duplicateEntity<T extends Entity>(item: T, takenIds: ReadonlySet<string>): T {
  const copy = structuredClone(item) as T & { userId?: number | null; labId?: number | null };
  copy.id = uniqueId(item.id, takenIds);
  copy.title = { vi: `${item.title.vi} (bản sao)`.trim(), en: `${item.title.en} (copy)`.trim() };
  copy.visible = false;
  delete copy.userId;
  delete copy.labId;
  return copy;
}
