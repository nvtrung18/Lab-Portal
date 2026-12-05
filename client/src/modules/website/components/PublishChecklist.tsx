import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '../../../shared/components';
import type { WebsiteIssue, WebsiteIssueCode, WebsiteLanguage, WebsiteReport } from '../validation';

const MAX_VISIBLE = 40;
const LANGUAGE_NAME: Record<WebsiteLanguage, { vi: string; en: string }> = {
  vi: { vi: 'tiếng Việt', en: 'Vietnamese' },
  en: { vi: 'tiếng Anh', en: 'English' },
};

interface Props {
  report: WebsiteReport;
  l: (vi: string, en: string) => string;
  onGo: (issue: WebsiteIssue) => void;
}

/** Danh sách cảnh báo trước khi xuất bản. Chỉ thông tin: không chặn xuất bản. */
export function PublishChecklist({ report, l, onGo }: Props) {
  const describe = (issue: WebsiteIssue) => {
    const languages = (issue.languages ?? []).map(language => l(LANGUAGE_NAME[language].vi, LANGUAGE_NAME[language].en)).join(', ');
    const messages: Record<WebsiteIssueCode, string> = {
      missingTitle: l(`Thiếu tiêu đề ${languages}`, `Missing ${languages} title`),
      missingDescription: l(`Thiếu mô tả ${languages}`, `Missing ${languages} description`),
      invalidEmail: l('Email không đúng định dạng', 'Invalid email address'),
      invalidUrl: l('Liên kết không hợp lệ', 'Invalid link'),
    };
    return messages[issue.code];
  };
  const shown = report.issues.slice(0, MAX_VISIBLE);
  if (!report.issues.length && !report.hidden) {
    return <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"><CheckCircle2 size={16} />{l('Không phát hiện vấn đề nào trong nội dung.', 'No content issues found.')}</p>;
  }
  return <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
    <p className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300"><AlertTriangle size={16} />{l(`${report.issues.length} mục cần xem lại (vẫn xuất bản được)`, `${report.issues.length} items to review (publishing is still allowed)`)}</p>
    {report.hidden > 0 && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{l(`${report.hidden} bản ghi đang ẩn sẽ không hiện trên website.`, `${report.hidden} hidden records will not appear on the website.`)}</p>}
    {shown.length > 0 && <ul className="mt-3 max-h-56 divide-y divide-amber-200/70 overflow-y-auto text-sm dark:divide-amber-900/50">{shown.map(issue => <li key={`${issue.code}:${issue.target.kind}:${issue.id}`} className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0"><span className="block truncate font-medium">{issue.label}</span><span className="block text-xs text-slate-600 dark:text-slate-400">{describe(issue)}</span></span>
      <Button size="sm" variant="outline" onClick={() => onGo(issue)}>{l('Đi tới', 'Go to')}</Button>
    </li>)}</ul>}
    {report.issues.length > shown.length && <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{l(`và ${report.issues.length - shown.length} mục khác`, `and ${report.issues.length - shown.length} more`)}</p>}
  </div>;
}
