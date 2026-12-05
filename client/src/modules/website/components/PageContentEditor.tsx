import { useEffect, useState, type ReactNode } from 'react';
import type { PageTemplate, WebsiteContent } from '../../../../../contracts/website-content';
import { useI18n } from '../../../shared/i18n';
import { withPages } from '../content';
import { ProductSectionsTransfer } from './ProductSectionsTransfer';
import { ContentLibraryEditor } from './ContentLibraryEditor';
import { HeroEditor } from './HeroEditor';
import { OurStoryEditor } from './OurStoryEditor';

interface Props {
  content: WebsiteContent;
  onChange: (content: WebsiteContent) => void;
  onPreview: (content: WebsiteContent, path: string) => void;
  /** Báo tab đang chọn để trang cha biết danh sách bản ghi nào cần hiển thị. */
  onSelectPage?: (template: PageTemplate) => void;
  /** Số bản ghi riêng của tab (thành viên, công bố, …) cộng vào số hiển thị trên menu. */
  recordCount?: (template: PageTemplate) => number;
  /** Danh sách bản ghi riêng của tab đang chọn, hiển thị trước phần thư viện nội dung. */
  renderRecords?: () => ReactNode;
  /** Yêu cầu chuyển tới một tab; `n` đổi để yêu cầu lặp lại vẫn có tác dụng. */
  focus?: { pageId: string; n: number } | null;
}

export function PageContentEditor({ content, onChange, onPreview, onSelectPage, recordCount, renderRecords, focus }: Props) {
  const { locale } = useI18n();
  const l = (vi: string, en: string) => locale === 'vi' ? vi : en;
  const editable = withPages(content);
  const pages = editable.pages;
  const [selectedId, setSelectedId] = useState(pages[0]?.id ?? '');
  const selected = pages.find(page => page.id === selectedId) ?? pages[0];
  const otherLocale = locale === 'vi' ? 'en' : 'vi';
  const selectedTemplate = selected?.template;
  useEffect(() => { if (selectedTemplate) onSelectPage?.(selectedTemplate); }, [selectedTemplate, onSelectPage]);
  useEffect(() => { if (focus) setSelectedId(focus.pageId); }, [focus]);
  return <div className="space-y-6">
    <div>
      <h3 className="text-lg font-semibold">{l('Nội dung trong các tab website', 'Website tab content')}</h3>
      <p className="mt-2 max-w-2xl text-sm text-slate-500">{l('Chọn tab để chỉnh mọi nội dung của tab đó: danh sách bản ghi riêng (thành viên, lĩnh vực nghiên cứu, công bố, đề tài, tin tức) và nội dung chọn từ thư viện, sắp xếp theo ý muốn. Trang chủ có mục chỉnh sửa Hero / Banner giới thiệu; Giới thiệu có mục Câu chuyện / Our Story. Menu và thông tin chung của website được giữ nguyên.', 'Choose a tab to edit everything in it: its own records (people, research areas, publications, projects, news) and content selected from the library, in any order. Homepage has a Hero / banner editor; About has an Our Story editor. The menu and general website information stay unchanged.')}</p>
    </div>
    <div className="grid min-w-0 gap-6 2xl:grid-cols-[230px_minmax(0,1fr)]">
      <nav aria-label={l('Các tab website', 'Website tabs')} className="app-section-nav space-y-2 self-start rounded-lg border border-slate-200 p-2 dark:border-slate-700">
        {pages.map(page => <button key={page.id} type="button" className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-3 text-left text-sm" aria-current={page.id === selected?.id ? 'page' : undefined} onClick={() => setSelectedId(page.id)}>
          <span className="min-w-0 flex-1 break-words font-semibold">{page.navigationTitle[locale] || page.navigationTitle[otherLocale] || page.title[locale] || page.title[otherLocale] || l('Trang bổ sung', 'Additional page')}</span>
          <span className="text-xs text-slate-500">{(page.sectionIds?.length ?? 0) + (recordCount?.(page.template) ?? 0)}</span>
        </button>)}
      </nav>
      {selected ? <div key={selected.id} className="min-w-0 space-y-6">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-700">
          <p className="text-xs text-slate-500">{l('Đang cấu hình nội dung cho tab', 'Configuring content in')}</p>
          <h3 className="mt-1 text-lg font-semibold">{selected.navigationTitle[locale] || selected.navigationTitle[otherLocale] || selected.title[locale]}</h3>
        </div>
        {selected.template === 'home' && <HeroEditor content={editable} page={selected} onChange={onChange} onPreview={onPreview} />}
        {selected.template === 'about' && <OurStoryEditor content={editable} page={selected} onChange={onChange} onPreview={onPreview} />}
        {selected.template === 'products' && <ProductSectionsTransfer content={editable} onChange={onChange} />}
        {renderRecords?.()}
        <ContentLibraryEditor content={editable} page={selected} onChange={onChange} onPreview={onPreview} />
      </div> : <p className="py-10 text-sm text-slate-500">{l('Chưa có tab website được cấu hình.', 'No website tabs are configured.')}</p>}
    </div>
  </div>;
}
