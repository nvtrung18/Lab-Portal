import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, Copy, Eye, EyeOff, Globe, Pencil, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import type { CollectionName, Entity, Member, PageTemplate, ResearchArea, WebsiteContent, WebsiteState } from '../../../../../contracts/website-content';
import { queryKeys } from '../../../shared/api';
import { Button, ConfirmDialog, Modal, toast } from '../../../shared/components';
import { useSaveShortcut } from '../../../shared/hooks';
import { useI18n } from '../../../shared/i18n';
import { getWebsiteMemberSources, getWebsiteState, saveWebsite, websiteAssetUrl } from '../api';
import { duplicateEntity, filterEntities, isUntranslated, moveToEdge, setVisibility, type VisibilityFilter } from '../list-ops';
import { getLabs } from '../../lab/api';
import { demoContent, scholarMembers, withPages, withScholarMembers } from '../content';
import { useWebsiteDraft } from '../hooks/useWebsiteDraft';
import { PublishChecklist } from '../components/PublishChecklist';
import { checkWebsiteContent, type WebsiteIssue } from '../validation';
import { inputClass } from '../components/EditorFields';
import { ScholarSyncPanel } from '../components/ScholarSyncPanel';
import { PageContentEditor } from '../components/PageContentEditor';
import { createMemberFromUser, createResearchFromLab, createRecord, putRecord, RecordEditor, type EditingRecord } from '../components/RecordEditor';
import { MemberSourcePicker } from '../components/MemberSourcePicker';
import { ResearchSourcePicker } from '../components/ResearchSourcePicker';
import { WebsitePreview } from '../components/WebsitePreview';

const QUERY_KEY = ['admin', 'website'] as const;
/** Mỗi tab website có danh sách bản ghi riêng (nếu có) được quản lý ngay trong tab đó. */
const PAGE_COLLECTION: Partial<Record<PageTemplate, CollectionName>> = {
  research: 'research', people: 'members', publications: 'publications', projects: 'projects', news: 'news',
};
const COLLECTION_TITLE: Record<CollectionName, { vi: string; en: string }> = {
  research: { vi: 'Lĩnh vực nghiên cứu', en: 'Research areas' },
  members: { vi: 'Thành viên', en: 'People' },
  publications: { vi: 'Publications', en: 'Publications' },
  projects: { vi: 'Đề tài giới thiệu', en: 'Public research projects' },
  news: { vi: 'Tin tức & sự kiện', en: 'News & events' },
};

export function AdminWebsitePage() {
  const { locale } = useI18n();
  const l = (vi: string, en: string) => locale === 'vi' ? vi : en;
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: getWebsiteState, refetchOnWindowFocus: false });
  const initialized = useRef(false);
  const { content, setContent, dirty, load } = useWebsiteDraft();
  const [pageTemplate, setPageTemplate] = useState<PageTemplate | null>(null);
  const [focus, setFocus] = useState<{ pageId: string; n: number } | null>(null);
  const activeCollection: CollectionName | null = pageTemplate ? PAGE_COLLECTION[pageTemplate] ?? null : null;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VisibilityFilter>('all');
  const [editing, setEditing] = useState<EditingRecord | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selectingMember, setSelectingMember] = useState<{ record: Member | null } | null>(null);
  const memberSources = useQuery({ queryKey: ['admin', 'website', 'member-sources'], queryFn: getWebsiteMemberSources,
    enabled: activeCollection === 'members' || selectingMember !== null, staleTime: 30_000 });
  const [selectingResearch, setSelectingResearch] = useState<{ record: ResearchArea | null } | null>(null);
  const researchSources = useQuery({ queryKey: queryKeys.admin.labs, queryFn: getLabs,
    enabled: activeCollection === 'research' || selectingResearch !== null, staleTime: 30_000 });
  const [preview, setPreview] = useState(false);
  const [previewContent, setPreviewContent] = useState<WebsiteContent | null>(null);
  const [previewPath, setPreviewPath] = useState<string | undefined>();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [deleting, setDeleting] = useState<Entity | null>(null);
  const [conflict, setConflict] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const hasUnpublished = useMemo(() => Boolean(query.data?.draft) && JSON.stringify(query.data?.draft) !== JSON.stringify(query.data?.published), [query.data]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!query.data || initialized.current) return;
    initialized.current = true;
    load(withPages(query.data.draft ?? query.data.published ?? structuredClone(demoContent)));
  }, [query.data, load]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  const mutation = useMutation({
    mutationFn: (publish: boolean) => saveWebsite({ revision: query.data?.revision ?? 0, content }, publish),
    onSuccess: (state: WebsiteState, publish: boolean) => {
      queryClient.setQueryData(QUERY_KEY, state);
      if (state.draft) load(state.draft);
      setConfirmPublish(false); setError('');
      toast.success(publish ? l('Đã xuất bản. Website sẽ hiển thị nội dung mới khi tải lại.', 'Published. Reload the website to see the new content.') : l('Đã lưu bản nháp. Nội dung công khai vẫn giữ nguyên.', 'Draft saved. Published content is unchanged.'));
    },
    onError: (reason: unknown) => {
      const fallback = l('Không lưu được nội dung.', 'Content could not be saved.');
      if (isAxiosError(reason) && reason.response?.status === 409) { setConfirmPublish(false); setConflict(true); return; }
      const message = isAxiosError<{ message?: string }>(reason) ? reason.response?.data.message ?? fallback : fallback;
      setError(message); toast.error(message);
    },
  });
  const publishReport = useMemo(() => confirmPublish ? checkWebsiteContent(content) : null, [confirmPublish, content]);
  function goToIssue(issue: WebsiteIssue) {
    setConfirmPublish(false);
    const pages = withPages(content).pages;
    if (issue.target.kind === 'library') {
      const page = pages.find(item => item.sectionIds?.includes(issue.id));
      if (page) setFocus({ pageId: page.id, n: Date.now() });
      return;
    }
    const collection = issue.target.collection;
    const record = (content.data[collection] as Entity[]).find(item => item.id === issue.id);
    const page = pages.find(item => PAGE_COLLECTION[item.template] === collection);
    if (page) setFocus({ pageId: page.id, n: Date.now() });
    setSearch(''); setFilter('all');
    if (record) setEditing({ collection, record: structuredClone(record) } as EditingRecord);
  }
  const canSave = Boolean(query.data) && !query.isError && !mutation.isPending;
  function saveDraft() { if (!canSave) return; setError(''); mutation.mutate(false); }
  useSaveShortcut(() => { if (dirty) saveDraft(); else toast.info(l('Không có thay đổi cần lưu.', 'No changes to save.')); });
  function reload() {
    void query.refetch().then(result => {
      if (!result.data) return;
      initialized.current = true;
      load(withPages(result.data.draft ?? result.data.published ?? structuredClone(demoContent)));
      setError('');
    });
  }
  const selectPage = useCallback((template: PageTemplate) => { setPageTemplate(template); setSearch(''); setFilter('all'); }, []);
  const records: Entity[] = activeCollection ? filterEntities(content.data[activeCollection] as Entity[], search, filter) : [];
  const editingUser = editing?.collection === 'members'
    ? memberSources.data?.find(user => user.id === editing.record.userId) : undefined;
  const editingLab = editing?.collection === 'research'
    ? researchSources.data?.find(lab => lab.id === editing.record.labId) : undefined;
  const articleEditorTitle = editing?.collection === 'publications' ? l('Biên tập công bố — Publications', 'Publication editor')
    : editing?.collection === 'projects' ? l('Biên tập dự án giới thiệu', 'Public project editor')
      : editing?.collection === 'news' ? l('Biên tập bài viết — Tin tức & sự kiện', 'Article editor — News & events') : null;
  function addRecord(collection: CollectionName) {
    if (collection === 'members') setSelectingMember({ record: null });
    else if (collection === 'research') setSelectingResearch({ record: null });
    else setEditing(createRecord(collection));
  }
  function previewRecord() {
    if (!editing) return;
    const template = editing.collection === 'members' ? 'people' : editing.collection;
    const page = withPages(content).pages.find(item => item.template === template);
    setPreviewContent({ ...content, data: putRecord(content.data, editing) });
    setPreviewPath(page ? `/${locale}/${encodeURIComponent(page.slug)}/${encodeURIComponent(editing.record.id)}` : undefined);
    setPreview(true);
  }
  function edit(id: string) {
    switch (activeCollection) {
      case 'research': { const record = content.data.research.find(item => item.id === id); if (record) setEditing({ collection: 'research', record: structuredClone(record) }); break; }
      case 'members': { const record = content.data.members.find(item => item.id === id); if (record) setEditing({ collection: 'members', record: structuredClone(record) }); break; }
      case 'publications': { const record = content.data.publications.find(item => item.id === id); if (record) setEditing({ collection: 'publications', record: structuredClone(record) }); break; }
      case 'projects': { const record = content.data.projects.find(item => item.id === id); if (record) setEditing({ collection: 'projects', record: structuredClone(record) }); break; }
      case 'news': { const record = content.data.news.find(item => item.id === id); if (record) setEditing({ collection: 'news', record: structuredClone(record) }); break; }
    }
  }
  function move(id: string, offset: number) {
    if (!activeCollection) return;
    const items = [...content.data[activeCollection]];
    const index = items.findIndex(item => item.id === id);
    const destination = index + offset;
    if (index < 0 || destination < 0 || destination >= items.length) return;
    [items[index], items[destination]] = [items[destination], items[index]];
    setContent({ ...content, data: { ...content.data, [activeCollection]: items } });
  }
  function replaceActive(items: Entity[]) {
    if (!activeCollection) return;
    setContent({ ...content, data: { ...content.data, [activeCollection]: items } });
  }
  function moveEdge(id: string, edge: 'top' | 'bottom') {
    if (activeCollection) replaceActive(moveToEdge(content.data[activeCollection] as Entity[], id, edge));
  }
  function duplicate(id: string) {
    if (!activeCollection) return;
    const items = content.data[activeCollection] as Entity[];
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return;
    const copy = duplicateEntity(items[index], new Set(items.map(item => item.id)));
    replaceActive([...items.slice(0, index + 1), copy, ...items.slice(index + 1)]);
    toast.success(l('Đã nhân bản và đặt ở trạng thái ẩn. Kiểm tra rồi bật hiển thị.', 'Duplicated and set to hidden. Review it, then show it.'));
  }
  function showAllFiltered(visible: boolean) {
    if (activeCollection) replaceActive(setVisibility(content.data[activeCollection] as Entity[], new Set(records.map(item => item.id)), visible));
  }
  function selectRecord(id: string, visible: boolean) {
    if (!activeCollection) return;
    setContent({ ...content, data: { ...content.data,
      [activeCollection]: content.data[activeCollection].map(item => item.id === id ? { ...item, visible } : item) } });
  }
  const publishedAt = query.data?.publishedAt ? new Date(query.data.publishedAt).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-GB') : l('Chưa xuất bản', 'Not published');
  return <section className="space-y-6">
    <div role="toolbar" aria-label={l('Thao tác website', 'Website actions')} className="sticky top-20 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white/95 px-5 py-3 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight"><Globe size={18} className="text-slate-500" />{l('Website giới thiệu', 'Laboratory website')}</h2>
        <p role="status" className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span className={`inline-flex items-center gap-1.5 font-semibold ${dirty ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200'}`}><span aria-hidden className={`h-2 w-2 rounded-full ${dirty ? 'bg-amber-500' : hasUnpublished ? 'bg-sky-500' : 'bg-emerald-500'}`} />{dirty ? l('Chưa lưu', 'Unsaved changes') : !query.data?.draft ? l('Đang dùng nội dung mẫu', 'Using template content') : hasUnpublished ? l('Đã lưu nháp, chưa xuất bản', 'Draft saved, not published') : l('Đã xuất bản', 'Published')}</span>
          <span aria-hidden>·</span><span>{publishedAt}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" aria-label={l('Tải lại từ máy chủ', 'Reload from server')} title={l('Tải lại', 'Reload')} disabled={query.isFetching || mutation.isPending} onClick={() => { if (dirty) setConfirmReload(true); else reload(); }}><RefreshCw size={16} /></Button>
        <Button size="sm" variant="outline" onClick={() => { setPreviewContent(null); setPreviewPath(undefined); setPreview(true); }}><Eye size={16} />{l('Xem trước', 'Preview')}</Button>
        <Button size="sm" variant="secondary" title="Ctrl+S" loading={mutation.isPending && mutation.variables === false} loadingText={l('Đang lưu…', 'Saving…')} disabled={!canSave} onClick={saveDraft}><Save size={16} />{l('Lưu nháp', 'Save draft')}</Button>
        <Button size="sm" disabled={!canSave} onClick={() => setConfirmPublish(true)}><Send size={16} />{l('Xuất bản', 'Publish')}</Button>
      </div>
    </div>
    {query.isLoading && <p role="status" className="text-sm text-slate-500">{l('Đang tải bản nháp đã lưu…', 'Loading the saved draft…')}</p>}
    {query.isError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{l('Không tải được nội dung từ backend. Bạn đang xem dữ liệu mẫu; lưu và xuất bản sẽ khả dụng sau khi kết nối thành công.', 'Backend content could not be loaded. Template data is shown; saving and publishing become available after reconnecting.')}</p>}
    <ConfirmDialog isOpen={confirmReload} variant="danger" title={l('Bỏ thay đổi chưa lưu?', 'Discard unsaved changes?')} message={l('Bản đang sửa sẽ bị thay bằng bản nháp đã lưu trên máy chủ.', 'Your edits will be replaced by the draft saved on the server.')} confirmLabel={l('Bỏ và tải lại', 'Discard and reload')} cancelLabel={l('Tiếp tục chỉnh sửa', 'Keep editing')} onCancel={() => setConfirmReload(false)} onConfirm={() => { setConfirmReload(false); reload(); }} />
    <ConfirmDialog isOpen={conflict} variant="primary" title={l('Nội dung đã được cập nhật ở nơi khác', 'Content was updated elsewhere')} message={l('Người khác (hoặc tab khác) đã lưu website sau khi bạn mở trang. Bạn có thể tải bản mới (mất chỉnh sửa chưa lưu) hoặc ở lại để sao chép nội dung cần giữ; lưu sẽ chưa được cho tới khi tải bản mới.', 'Someone else (or another tab) saved the website after you opened this page. Load the latest version (unsaved edits are lost) or stay to copy what you need; saving stays blocked until you load the latest version.')} confirmLabel={l('Tải bản mới', 'Load latest')} cancelLabel={l('Ở lại', 'Stay')} onCancel={() => setConflict(false)} onConfirm={() => { setConflict(false); reload(); }} />
    {error && !confirmPublish && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    <div className="min-w-0">
      <fieldset disabled={!query.data || query.isLoading || mutation.isPending} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <PageContentEditor content={content} onChange={setContent} focus={focus}
          onPreview={(draft, path) => { setPreviewContent(draft); setPreviewPath(`/${locale}${path}`); setPreview(true); }}
          onSelectPage={selectPage}
          recordCount={template => { const collection = PAGE_COLLECTION[template]; return collection ? content.data[collection].length : 0; }}
          renderRecords={() => activeCollection ? <section className="space-y-4 border-b border-slate-200 pb-8 dark:border-slate-700" aria-label={l(COLLECTION_TITLE[activeCollection].vi, COLLECTION_TITLE[activeCollection].en)}>
          <h3 className="text-lg font-semibold">{l(COLLECTION_TITLE[activeCollection].vi, COLLECTION_TITLE[activeCollection].en)} <span className="ml-2 text-sm text-slate-500">({content.data[activeCollection].length})</span></h3>
          {activeCollection === 'members' && <ScholarSyncPanel members={content.data.members} />}
          <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><input aria-label={l('Tìm bản ghi', 'Find records')} type="search" className={`${inputClass} max-w-sm`} placeholder={l('Tìm theo tiêu đề hoặc tên…', 'Search titles or names…')} value={search} onChange={e => setSearch(e.target.value)} />
            <select aria-label={l('Lọc theo trạng thái', 'Filter by status')} className={`${inputClass} w-auto`} value={filter} onChange={e => setFilter(e.target.value as VisibilityFilter)}>
              <option value="all">{l('Tất cả', 'All')}</option><option value="visible">{l('Đang hiện', 'Visible')}</option><option value="hidden">{l('Đang ẩn', 'Hidden')}</option><option value="untranslated">{l('Thiếu bản dịch/mô tả', 'Missing translation')}</option>
            </select>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!records.length} onClick={() => showAllFiltered(true)}><Eye size={16} />{l(`Hiện ${records.length} mục`, `Show ${records.length}`)}</Button>
              <Button size="sm" variant="outline" disabled={!records.length} onClick={() => showAllFiltered(false)}><EyeOff size={16} />{l(`Ẩn ${records.length} mục`, `Hide ${records.length}`)}</Button>
              <Button size="sm" onClick={() => addRecord(activeCollection)}><Plus size={16} />{activeCollection === 'members' ? l('Thêm từ người dùng', 'Add from users') : activeCollection === 'research' ? l('Thêm từ lĩnh vực nghiên cứu', 'Add from research areas') : l('Thêm mới', 'Add record')}</Button>
            </div></div>
          {activeCollection === 'members' && <p className="mb-4 text-sm text-slate-500">{l('Chọn người dùng rồi chỉnh hồ sơ hiển thị riêng cho từng người. Tích Hiển thị, xem trước và xuất bản để đưa lên website.', 'Select users and edit each public profile separately. Check Show, preview and publish to display them on the website.')}</p>}
          {activeCollection === 'members' && <div className="mb-5 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="outline" onClick={() => {
              setContent(withScholarMembers(content)); setSearch('');
              toast.success(l(`Đã cập nhật tên, vai trò và thứ tự phân tầng cho ${scholarMembers.length} hồ sơ Scholar. Xem trước rồi lưu nháp hoặc xuất bản.`, `Updated names, roles and hierarchy order for ${scholarMembers.length} Scholar profiles. Preview, then save or publish.`));
            }}><Plus size={16} />{l(`Áp dụng phân tầng ${scholarMembers.length} hồ sơ Scholar`, `Apply hierarchy to ${scholarMembers.length} Scholar profiles`)}</Button>
            <span className="text-xs text-slate-500">{l('Ngày lấy dữ liệu được ghi riêng trong từng hồ sơ Scholar.', 'Each Scholar profile records its own retrieval date.')}</span>
          </div>}
          {activeCollection === 'research' && <p className="mb-4 text-sm text-slate-500">{l('Chọn lĩnh vực nghiên cứu hiện có rồi chỉnh tên giới thiệu, mô tả, ảnh và chủ đề cho website. Tích Hiển thị, xem trước và xuất bản.', 'Select an existing research area and edit its public name, description, image and topics. Check Show, preview and publish.')}</p>}
          {activeCollection === 'news' && <p className="mb-4 text-sm text-slate-500">{l('Soạn bài viết, tin tức hoặc sự kiện trong form riêng. Có thể bổ sung tên nguồn và link bài gốc, xem trước rồi lưu nháp hoặc xuất bản.', 'Compose articles, news or events in the article form. Optionally add the source name and original article link, preview, then save a draft or publish.')}</p>}
          {activeCollection === 'publications' && <p className="mb-4 text-sm text-slate-500">{l('Nhập loại công bố, tác giả và tài nguyên DOI/PDF/Code; soạn nội dung giới thiệu và bổ sung nguồn/link gốc nếu có. Xem trước rồi lưu nháp hoặc xuất bản.', 'Enter publication type, contributors and DOI/PDF/Code resources; compose the article and optionally add its original source. Preview, then save a draft or publish.')}</p>}
          {activeCollection === 'projects' && <p className="mb-4 text-sm text-slate-500">{l('Nhập thông tin đề tài, mục tiêu và người phụ trách; soạn bài giới thiệu với ảnh, liên kết và nguồn/link gốc nếu có. Xem trước rồi lưu nháp hoặc xuất bản.', 'Enter project details, objectives and lead; compose the project article with images, links and an optional original source. Preview, then save a draft or publish.')}</p>}
          <div className="divide-y divide-slate-200 dark:divide-slate-800">{records.map(item => <article key={item.id} className="flex flex-wrap items-start justify-between gap-4 py-5">
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={item.visible !== false} onChange={event => selectRecord(item.id, event.target.checked)} />{l('Hiển thị', 'Show')}</label>
            {(item as { image?: string }).image ? <img src={websiteAssetUrl((item as { image?: string }).image ?? '')} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-md bg-slate-100 object-cover dark:bg-slate-800" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-md bg-slate-100 dark:bg-slate-800" />}
            <div className="min-w-0 flex-1"><h3 className="break-words text-base font-semibold">{item.title[locale] || item.title[locale === 'vi' ? 'en' : 'vi'] || l('Chưa có tiêu đề', 'Untitled')}</h3><p className="mt-1 line-clamp-2 text-sm text-slate-500">{item.description[locale]}</p><span className={`mt-2 inline-block text-xs ${item.visible === false ? 'text-slate-500' : 'text-emerald-600'}`}>{item.visible === false ? l('Đang ẩn', 'Hidden') : l('Được hiển thị khi xuất bản', 'Visible when published')}</span>{isUntranslated(item) && <span className="ml-2 mt-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">{l('Thiếu bản dịch/mô tả', 'Missing translation')}</span>}</div>
            <div className="flex shrink-0 gap-1">
              <button type="button" aria-label={l('Đưa lên đầu', 'Move to top')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => moveEdge(item.id, 'top')}><ChevronsUp size={16} /></button>
              <button type="button" aria-label={l('Đưa lên', 'Move up')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => move(item.id, -1)}><ArrowUp size={16} /></button>
              <button type="button" aria-label={l('Đưa xuống', 'Move down')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => move(item.id, 1)}><ArrowDown size={16} /></button>
              <button type="button" aria-label={l('Đưa xuống cuối', 'Move to bottom')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => moveEdge(item.id, 'bottom')}><ChevronsDown size={16} /></button>
              <button type="button" aria-label={l('Chỉnh sửa', 'Edit')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => edit(item.id)}><Pencil size={16} /></button>
              <button type="button" aria-label={l('Nhân bản', 'Duplicate')} className="rounded-md p-3 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => duplicate(item.id)}><Copy size={16} /></button>
              <button type="button" aria-label={l('Xóa bản ghi', 'Delete record')} className="rounded-md p-3 text-red-600 hover:bg-red-50" onClick={() => setDeleting(item)}><Trash2 size={16} /></button>
            </div>
          </article>)}</div>
          {!records.length && <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-slate-500">
            {content.data[activeCollection].length === 0
              ? <><p>{l('Chưa có bản ghi nào trong mục này.', 'There are no records in this section yet.')}</p><Button size="sm" onClick={() => addRecord(activeCollection)}><Plus size={16} />{l('Thêm bản ghi đầu tiên', 'Add the first record')}</Button></>
              : <><p>{l('Không có bản ghi khớp từ khóa hoặc bộ lọc.', 'No records match the search or filter.')}</p><Button size="sm" variant="outline" onClick={() => { setSearch(''); setFilter('all'); }}>{l('Xóa bộ lọc', 'Clear filters')}</Button></>}
          </div>}
          </>
        </section> : null} />
      </fieldset>
    </div>
    {editing && !selectingMember && !selectingResearch && <Modal title={articleEditorTitle ?? l('Chỉnh sửa nội dung website', 'Edit website content')} size={articleEditorTitle ? 'full' : '2xl'} closeDisabled={uploading} onClose={() => { if (!uploading) setEditing(null); }}><form onSubmit={e => { e.preventDefault(); if (uploading) return; setContent({ ...content, data: putRecord(content.data, editing) }); setEditing(null); }}>
      {editing.collection === 'research' && <div className="mb-6 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
        <h3 className="text-sm font-semibold">{l('Lĩnh vực nghiên cứu liên kết', 'Linked research area')}</h3>
        <p className="break-words text-sm">{editingLab ? editingLab.labName : editing.record.labId != null ? l(`Lĩnh vực #${editing.record.labId} — thông tin hiện không khả dụng`, `Research area #${editing.record.labId} — details currently unavailable`) : l('Nội dung cũ chưa liên kết lĩnh vực nghiên cứu.', 'Legacy content without a linked research area.')}</p>
        <p className="text-xs text-slate-500">{l('Các trường bên dưới chỉ chỉnh hồ sơ giới thiệu công khai của lĩnh vực nghiên cứu trên website.', 'The fields below edit the public website profile of this research area.')}</p>
        <Button size="sm" variant="outline" onClick={() => setSelectingResearch({ record: editing.record })}>{editing.record.labId == null ? l('Liên kết lĩnh vực nghiên cứu', 'Link a research area') : l('Đổi lĩnh vực liên kết', 'Change linked area')}</Button>
      </div>}
      {editing.collection === 'members' && <div className="mb-6 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
        <h3 className="text-sm font-semibold">{l('Tài khoản liên kết', 'Linked account')}</h3>
        <p className="break-words text-sm">{editingUser ? `${editingUser.fullName || editingUser.username} (@${editingUser.username})` : editing.record.userId != null ? l(`Tài khoản #${editing.record.userId} — thông tin hiện không khả dụng`, `Account #${editing.record.userId} — details currently unavailable`) : l('Hồ sơ cũ chưa liên kết người dùng.', 'Legacy profile without a linked account.')}</p>
        <p className="text-xs text-slate-500">{l('Các trường bên dưới chỉ sửa hồ sơ công khai trên website. Vai trò học thuật không thay đổi quyền tài khoản.', 'The fields below edit only the public website profile. Academic role does not change account permissions.')}</p>
        <Button size="sm" variant="outline" onClick={() => setSelectingMember({ record: editing.record })}>{editing.record.userId == null ? l('Liên kết người dùng', 'Link a user') : l('Đổi người dùng liên kết', 'Change linked user')}</Button>
      </div>}
      <RecordEditor onBusyChange={setUploading} value={editing} data={content.data} onChange={setEditing} /><div className="app-form-actions mt-7 flex flex-wrap justify-end gap-3"><Button disabled={uploading} variant="outline" onClick={() => setEditing(null)}>{l('Hủy', 'Cancel')}</Button><Button disabled={uploading} variant="outline" onClick={previewRecord}><Eye size={16} />{l('Xem trước', 'Preview')}</Button><Button disabled={uploading} type="submit">{l('Áp dụng vào bản nháp', 'Apply to draft')}</Button></div></form></Modal>}
    {selectingMember && <Modal title={l('Chọn Thành viên từ người dùng', 'Select a member from users')} size="xl" onClose={() => setSelectingMember(null)}>
      <MemberSourcePicker users={memberSources.data ?? []} members={content.data.members} target={selectingMember.record}
        loading={memberSources.isPending} failed={memberSources.isError} refreshing={memberSources.isFetching}
        onRetry={() => { void memberSources.refetch(); }} onSelect={user => {
          setEditing(selectingMember.record ? { collection: 'members', record: { ...selectingMember.record, userId: user.id } } : createMemberFromUser(user));
          setSelectingMember(null);
        }} />
    </Modal>}
    {selectingResearch && <Modal title={l('Chọn lĩnh vực nghiên cứu để giới thiệu', 'Select a research area to feature')} size="xl" onClose={() => setSelectingResearch(null)}>
      <ResearchSourcePicker labs={researchSources.data ?? []} research={content.data.research} target={selectingResearch.record}
        loading={researchSources.isPending} failed={researchSources.isError} refreshing={researchSources.isFetching}
        onRetry={() => { void researchSources.refetch(); }} onSelect={lab => {
          setEditing(selectingResearch.record ? { collection: 'research', record: { ...selectingResearch.record, labId: lab.id } } : createResearchFromLab(lab));
          setSelectingResearch(null);
        }} />
    </Modal>}
    {deleting && activeCollection && <Modal title={l('Xóa nội dung?', 'Delete content?')} onClose={() => setDeleting(null)}><p className="text-sm">{l('Bản ghi sẽ bị xóa khỏi nội dung đang chỉnh sửa. Website công khai chỉ thay đổi khi bạn xuất bản.', 'The record will be removed from the working draft. The public website changes only after publication.')}</p><div className="mt-6 flex justify-end gap-3"><Button variant="outline" onClick={() => setDeleting(null)}>{l('Hủy', 'Cancel')}</Button><Button variant="danger" onClick={() => { setContent({ ...content, data: { ...content.data, [activeCollection]: content.data[activeCollection].filter(item => item.id !== deleting.id) } }); setDeleting(null); }}>{l('Xóa', 'Delete')}</Button></div></Modal>}
    {confirmPublish && <Modal title={l('Xuất bản nội dung đang chỉnh sửa?', 'Publish the current content?')} onClose={() => !mutation.isPending && setConfirmPublish(false)} closeDisabled={mutation.isPending}><p className="text-sm">{l('Các thay đổi, bao gồm trường để trống và bản ghi đã ẩn hoặc xóa, sẽ thay thế nội dung công khai hiện tại.', 'The changes, including empty fields and hidden or deleted records, will replace the currently published content.')}</p>{publishReport && <PublishChecklist report={publishReport} l={l} onGo={goToIssue} />}{error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}<div className="mt-6 flex justify-end gap-3"><Button variant="outline" disabled={mutation.isPending} onClick={() => setConfirmPublish(false)}>{l('Hủy', 'Cancel')}</Button><Button loading={mutation.isPending} onClick={() => { setError(''); mutation.mutate(true); }}>{l('Xuất bản', 'Publish')}</Button></div></Modal>}
    {preview && <WebsitePreview content={previewContent ?? content} path={previewPath} onClose={() => { setPreview(false); setPreviewContent(null); }} />}
  </section>;
}
