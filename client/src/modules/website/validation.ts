import type { CollectionName, Entity, LocalizedText, WebsiteContent } from '../../../../contracts/website-content';

export type WebsiteIssueCode = 'missingTitle' | 'missingDescription' | 'invalidEmail' | 'invalidUrl';
export type WebsiteLanguage = 'vi' | 'en';
export type WebsiteIssueTarget = { kind: 'library' } | { kind: 'collection'; collection: CollectionName };

export interface WebsiteIssue {
  code: WebsiteIssueCode;
  target: WebsiteIssueTarget;
  id: string;
  /** Tên hiển thị của bản ghi (rơi về id khi chưa có tiêu đề). */
  label: string;
  /** Ngôn ngữ còn thiếu, chỉ có với missingTitle/missingDescription. */
  languages?: WebsiteLanguage[];
}

export interface WebsiteReport {
  issues: WebsiteIssue[];
  /** Số bản ghi đang ẩn (thư viện nội dung + các bộ dữ liệu). */
  hidden: number;
}

const COLLECTIONS: CollectionName[] = ['research', 'members', 'publications', 'projects', 'news'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function missing(text: LocalizedText | null | undefined): WebsiteLanguage[] {
  const out: WebsiteLanguage[] = [];
  if (!text?.vi?.trim()) out.push('vi');
  if (!text?.en?.trim()) out.push('en');
  return out;
}

function label(item: Pick<Entity, 'id' | 'title'>): string {
  return item.title?.vi?.trim() || item.title?.en?.trim() || item.id;
}

/** Chấp nhận http(s), mailto, đường dẫn tương đối và neo; chuỗi rỗng nghĩa là không có liên kết. */
export function isAcceptableUrl(value: string): boolean {
  const url = value.trim();
  return !url || /^(https?:\/\/\S+|mailto:\S+|\/\S*|#\S*)$/i.test(url);
}

/**
 * Kiểm tra nội dung trước khi xuất bản. Chỉ để cảnh báo: server cho phép trường rỗng có chủ đích
 * nên kết quả không bao giờ được dùng để chặn lưu hay xuất bản.
 */
export function checkWebsiteContent(content: WebsiteContent): WebsiteReport {
  const issues: WebsiteIssue[] = [];
  let hidden = 0;
  for (const item of content.contentLibrary ?? []) {
    if (item.visible === false) hidden++;
    const target: WebsiteIssueTarget = { kind: 'library' };
    const titleLanguages = missing(item.title);
    if (titleLanguages.length) issues.push({ code: 'missingTitle', target, id: item.id, label: label(item), languages: titleLanguages });
    if (!isAcceptableUrl(item.linkUrl ?? '')) issues.push({ code: 'invalidUrl', target, id: item.id, label: label(item) });
  }
  for (const collection of COLLECTIONS) {
    for (const item of content.data[collection] as Entity[]) {
      if (item.visible === false) hidden++;
      const target: WebsiteIssueTarget = { kind: 'collection', collection };
      const titleLanguages = missing(item.title);
      if (titleLanguages.length) issues.push({ code: 'missingTitle', target, id: item.id, label: label(item), languages: titleLanguages });
      const descriptionLanguages = missing(item.description);
      if (descriptionLanguages.length) issues.push({ code: 'missingDescription', target, id: item.id, label: label(item), languages: descriptionLanguages });
      const email = (item as { email?: string }).email;
      if (email?.trim() && !EMAIL.test(email.trim())) issues.push({ code: 'invalidEmail', target, id: item.id, label: label(item) });
      const sourceUrl = (item as { sourceUrl?: string | null }).sourceUrl;
      if (sourceUrl && !isAcceptableUrl(sourceUrl)) issues.push({ code: 'invalidUrl', target, id: item.id, label: label(item) });
    }
  }
  return { issues, hidden };
}
