import axios from 'axios';
import { BookOpenCheck, FileText, FileUp, RefreshCw, Trash2, Upload } from 'lucide-react';
import { DragEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';

import { getStoredRole, getStoredUser } from '../../../shared/api';
import { Button, ConfirmDialog, PageHeader } from '../../../shared/components';
import { translateBackendMessage, useI18n } from '../../../shared/i18n';
import type { Response } from '../../../shared/types';
import { getPermissions } from '../../../shared/auth/permissions';
import { getActiveMemberships, getManagedLabId, getManagedLabName, getMembershipLabId } from '../../../shared/utils/membership';
import { useGroupsByTopic, useMyResearchGroups, useResearchProjectsByLab, useResearchTopicsByLab } from '../../research/hooks';
import { useCurrentUser } from '../../user/hooks';
import { extractKnowledgeFile, ingestKnowledgeDocument, reindexKnowledgeDocument, revokeKnowledgeDocument } from '../api';
import type { KnowledgeDocumentRequest, KnowledgeDomain, KnowledgeExtractedText, KnowledgeVisibility } from '../types';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ACCEPTED_FILES = '.pdf,.docx,.png,.jpg,.jpeg,.txt,.md,.csv,.json';

const uploadErrorKeys: Record<string, string> = {
  'RAG file type is not supported': 'knowledge.errorFileType',
  'RAG file is too large': 'knowledge.errorFileSize',
  'RAG file content does not match its type': 'knowledge.errorFileMismatch',
  'RAG file has no extractable text': 'knowledge.errorFileEmpty',
  'RAG extracted text is too long': 'knowledge.errorFileLong',
  'RAG file could not be read': 'knowledge.errorFileRead',
  'RAG file is required': 'knowledge.errorFileEmpty',
  'RAG OCR is not available': 'knowledge.errorFileOcrUnavailable',
  'RAG OCR is busy': 'knowledge.errorFileOcrBusy',
  'RAG OCR timed out': 'knowledge.errorFileOcrTimeout',
  'RAG OCR failed': 'knowledge.errorFileRead',
  'RAG file needs OCR on too many pages': 'knowledge.errorFileOcrPages',
};

function getUploadError(error: unknown, t: ReturnType<typeof useI18n>['t']) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 413) return t('knowledge.errorFileSize');
    const message = (error.response?.data as Partial<Response<unknown>> | undefined)?.message;
    const key = message ? uploadErrorKeys[message] : undefined;
    if (key) return t(key);
  }
  return t('knowledge.errorFileRead');
}

/** Mã tài nguyên từ tên file: bỏ dấu, chỉ giữ chữ/số/._-, khớp quy tắc `[A-Za-z0-9][A-Za-z0-9._:-]*` của backend. */
function resourceIdFromFileName(fileName: string) {
  const slug = fileName
    .replace(/\.[^.]+$/, '')
    .normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '').slice(0, 120);
  return slug || `tai-lieu-${Date.now()}`;
}

function getError(error: unknown, t: ReturnType<typeof useI18n>['t']) {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as Partial<Response<unknown>> | undefined)?.message;
    if (message === 'RAG reindex must preserve permission metadata and increase version') {
      return t('knowledge.errorReindex');
    }
    if (message === 'An active RAG document already exists for the resource') {
      return t('knowledge.errorDuplicate');
    }
    if (message === 'RAG document not found') {
      return t('knowledge.errorNotFound');
    }
    return translateBackendMessage(message) ?? t('knowledge.errorUpdate');
  }
  return t('knowledge.errorGeneric');
}

const managerScopeOptions: Array<{ value: KnowledgeVisibility; labelKey: string }> = [
  { value: 'LAB_MEMBERS', labelKey: 'knowledge.scopeLabMembers' },
  { value: 'PROJECT_MEMBERS', labelKey: 'knowledge.scopeProjectMembers' },
  { value: 'GROUP_MEMBERS', labelKey: 'knowledge.scopeGroupMembers' },
  { value: 'OWNER', labelKey: 'knowledge.scopeOwner' },
];

export function KnowledgePage() {
  const { t } = useI18n();
  const isAdmin = getStoredRole()?.replace(/^ROLE_/, '') === 'ADMIN';
  const { data: currentUser } = useCurrentUser();
  const scopedUser = currentUser ?? getStoredUser();
  // A Project Manager or a member adds knowledge only for a project they manage or a group they belong to.
  const scopedOnly = !isAdmin && !getPermissions(scopedUser).hasFacilityDuty;
  const managedLabId = getManagedLabId(scopedUser)
    ?? (scopedOnly ? getMembershipLabId(getActiveMemberships(scopedUser)[0] ?? {}) : null);
  const managedLabName = getManagedLabName(scopedUser);
  const projectsQuery = useResearchProjectsByLab(!isAdmin ? managedLabId : null);
  const topicsQuery = useResearchTopicsByLab(!isAdmin && !scopedOnly ? managedLabId : null);
  const [domain, setDomain] = useState<KnowledgeDomain>(isAdmin ? 'ADMIN' : scopedOnly ? 'RESEARCH' : 'LAB');
  const [visibility, setVisibility] = useState<KnowledgeVisibility>(isAdmin ? 'ADMIN_ONLY' : scopedOnly ? 'GROUP_MEMBERS' : 'LAB_MEMBERS');
  const [resourceId, setResourceId] = useState('');
  const [version, setVersion] = useState('1');
  const [sourceType, setSourceType] = useState('POLICY');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [projectId, setProjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [error, setError] = useState('');
  const [revokeConfirmationOpen, setRevokeConfirmationOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploaded, setUploaded] = useState<KnowledgeExtractedText | null>(null);
  const [pendingUpload, setPendingUpload] = useState<KnowledgeExtractedText | null>(null);
  const [lastResult, setLastResult] = useState<Awaited<ReturnType<typeof ingestKnowledgeDocument>> | null>(null);
  const myGroupsQuery = useMyResearchGroups(scopedOnly && visibility === 'GROUP_MEMBERS' ? managedLabId : null);
  const projectOptions = useMemo(() => (projectsQuery.data ?? [])
    .filter((project) => !scopedOnly || project.managerId === scopedUser?.id || project.secretaryId === scopedUser?.id)
    .map((project) => ({
    value: String(project.id),
    label: project.code ? `${project.code} — ${project.title}` : project.title,
  })), [projectsQuery.data, scopedOnly, scopedUser?.id]);
  const localizedManagerScopeOptions = useMemo(() => managerScopeOptions
    .filter((option) => !scopedOnly || option.value !== 'LAB_MEMBERS')
    .map((option) => ({
    value: option.value,
    label: t(option.labelKey),
  })), [t, scopedOnly]);
  const topicOptions = useMemo(() => (topicsQuery.data ?? []).map((topic) => ({
    value: String(topic.id),
    label: topic.name,
  })), [topicsQuery.data]);
  const groupsQuery = useGroupsByTopic(
    visibility === 'GROUP_MEMBERS' ? managedLabId : null,
    visibility === 'GROUP_MEMBERS' && Number(topicId) > 0 ? Number(topicId) : null,
  );
  const groupOptions = useMemo(() => (scopedOnly ? myGroupsQuery.data : groupsQuery.data ?? [])?.map((group) => ({
    value: String(group.id),
    label: group.name,
  })) ?? [], [groupsQuery.data, myGroupsQuery.data, scopedOnly]);

  const changeVisibility = (nextVisibility: KnowledgeVisibility) => {
    setVisibility(nextVisibility);
    setDomain(nextVisibility === 'PROJECT_MEMBERS' || nextVisibility === 'GROUP_MEMBERS' ? 'RESEARCH' : 'LAB');
    setProjectId('');
    setTopicId('');
    setGroupId('');
    setError('');
  };

  const changeGroup = (nextGroupId: string) => {
    setGroupId(nextGroupId);
    setProjectId('');
    setError('');
  };

  const save = useMutation({
    mutationFn: (request: KnowledgeDocumentRequest) => documentId
      ? reindexKnowledgeDocument(Number(documentId), request)
      : ingestKnowledgeDocument(request),
    onSuccess: (result) => {
      setError('');
      setLastResult(result);
      setDocumentId(String(result.documentId));
      setVersion(String(result.version + 1));
    },
  });
  const revoke = useMutation({
    mutationFn: () => revokeKnowledgeDocument(Number(documentId)),
    onSuccess: () => { setLastResult(null); setDocumentId(''); },
  });

  const applyUpload = (result: KnowledgeExtractedText) => {
    setContent(result.text);
    setUploaded(result);
    if (!title.trim()) setTitle(result.fileName.replace(/\.[^.]+$/, ''));
    if (!resourceId.trim() && !documentId) setResourceId(resourceIdFromFileName(result.fileName));
    setError('');
  };
  const extract = useMutation({
    mutationFn: extractKnowledgeFile,
    onSuccess: (result) => {
      setUploadError('');
      if (content.trim()) setPendingUpload(result);
      else applyUpload(result);
    },
    onError: (reason) => setUploadError(getUploadError(reason, t)),
  });
  const chooseFile = (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    if (file.size > MAX_UPLOAD_BYTES) { setUploadError(t('knowledge.errorFileSize')); return; }
    extract.mutate(file);
  };
  const dropFile = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const needsProject = visibility === 'PROJECT_MEMBERS';
    const needsGroup = visibility === 'GROUP_MEMBERS';
    const parsedVersion = Number(version);
    if (!resourceId.trim() || !title.trim() || !content.trim() || !Number.isInteger(parsedVersion) || parsedVersion <= 0) {
      setError(t('knowledge.validationRequired')); return;
    }
    if (!/^[A-Z][A-Z0-9_]*$/.test(sourceType)) {
      setError(t('knowledge.validationSource')); return;
    }
    if (!isAdmin && !managedLabId) { setError(t('knowledge.validationManager')); return; }
    if (needsProject && Number(projectId) <= 0) { setError(t('knowledge.validationProject')); return; }
    if (needsGroup && Number(groupId) <= 0) { setError(t('knowledge.validationGroup')); return; }
    setError(''); setLastResult(null);
    save.mutate({
      domain, resourceId: resourceId.trim(), version: parsedVersion, sourceType,
      title: title.trim(), content: content.trim(), visibility,
      ...(!isAdmin ? { labId: managedLabId! } : {}),
      ...(needsProject ? { projectId: Number(projectId) } : {}),
      ...(needsGroup ? { groupId: Number(groupId) } : {}),
    });
  };

  const startNewDocument = () => {
    setDocumentId('');
    setResourceId('');
    setVersion('1');
    setSourceType('POLICY');
    setTitle('');
    setContent('');
    setProjectId('');
    setTopicId('');
    setGroupId('');
    setDomain(isAdmin ? 'ADMIN' : scopedOnly ? 'RESEARCH' : 'LAB');
    setVisibility(isAdmin ? 'ADMIN_ONLY' : scopedOnly ? 'GROUP_MEMBERS' : 'LAB_MEMBERS');
    setError('');
    setLastResult(null);
    setUploaded(null);
    setUploadError('');
    extract.reset();
    save.reset();
    revoke.reset();
  };

  return (
    <section className="mx-auto max-w-6xl">
      <PageHeader className="mb-6" icon={BookOpenCheck} title={t('knowledge.title')} />
      {!isAdmin && managedLabName ? <div className="mb-5 break-words rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200"><span className="font-semibold">{t('knowledge.managedLab')}</span> {managedLabName}</div> : null}
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5" onSubmit={submit}>
          {documentId ? <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200"><p className="font-semibold">{t('knowledge.updating', undefined, { id: documentId })}</p></div> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {isAdmin ? <Select disabled label={t('knowledge.scope')} value="ADMIN_ONLY" options={[{ value: 'ADMIN_ONLY', label: t('knowledge.adminOnly') }]} onChange={() => undefined} /> : <Select disabled={Boolean(documentId)} label={t('knowledge.audience')} value={visibility} options={localizedManagerScopeOptions} onChange={(value) => changeVisibility(value as KnowledgeVisibility)} />}
            <TextInput label={t('knowledge.resourceId')} value={resourceId} onChange={setResourceId} placeholder={t('knowledge.resourcePlaceholder')} />
            {visibility === 'PROJECT_MEMBERS' ? <Select disabled={Boolean(documentId) || projectsQuery.isLoading} label={t('knowledge.project')} value={projectId} placeholder={projectsQuery.isLoading ? t('knowledge.loadingProjects') : t('knowledge.choose')} options={projectOptions} onChange={(value) => { setProjectId(value); setError(''); }} /> : null}
            {visibility === 'GROUP_MEMBERS' && !scopedOnly ? <Select disabled={Boolean(documentId) || topicsQuery.isLoading} label={t('knowledge.topic')} value={topicId} placeholder={topicsQuery.isLoading ? t('knowledge.loadingTopics') : t('knowledge.choose')} options={topicOptions} onChange={(value) => { setTopicId(value); setGroupId(''); setError(''); }} /> : null}
            {visibility === 'GROUP_MEMBERS' && (topicId || scopedOnly) ? <Select disabled={Boolean(documentId) || (scopedOnly ? myGroupsQuery.isLoading : groupsQuery.isLoading)} label={t('knowledge.group')} value={groupId} placeholder={(scopedOnly ? myGroupsQuery.isLoading : groupsQuery.isLoading) ? t('knowledge.loadingGroups') : t('knowledge.choose')} options={groupOptions} onChange={changeGroup} /> : null}
          </div>
          {!isAdmin && (projectsQuery.isError || topicsQuery.isError || groupsQuery.isError) ? <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">{t('knowledge.loadOptionsFailed')}</p> : null}
          {!isAdmin && visibility === 'PROJECT_MEMBERS' && !projectsQuery.isLoading && projectOptions.length === 0 ? <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{t('knowledge.noProjects')}</p> : null}
          {!isAdmin && !scopedOnly && visibility === 'GROUP_MEMBERS' && !topicsQuery.isLoading && topicOptions.length === 0 ? <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{t('knowledge.noTopics')}</p> : null}
          {!isAdmin && visibility === 'GROUP_MEMBERS' && topicId && !groupsQuery.isLoading && groupOptions.length === 0 ? <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{t('knowledge.noGroups')}</p> : null}
          <div
            className={`mt-4 rounded-lg border-2 border-dashed p-4 text-center transition-colors ${dragging ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/20' : 'border-slate-300 dark:border-slate-700'}`}
            onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={() => setDragging(false)}
            onDrop={dropFile}
          >
            <input ref={fileInput} accept={ACCEPTED_FILES} aria-label={t('knowledge.uploadTitle')} className="sr-only" type="file" onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ''; }} />
            <Upload aria-hidden="true" className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('knowledge.uploadTitle')}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('knowledge.uploadHint')}</p>
            <Button className="mt-3" loading={extract.isPending} loadingText={t('knowledge.uploading')} size="sm" type="button" variant="outline" onClick={() => fileInput.current?.click()}>{t('knowledge.uploadChoose')}</Button>
            <p className="mt-2 text-xs text-slate-400">{t('knowledge.uploadDrop')}</p>
            {uploaded ? <p className="mt-3 inline-flex max-w-full items-center gap-2 rounded-md bg-emerald-50 px-3 py-1.5 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200" role="status"><FileText aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="truncate">{t('knowledge.uploadedFile', undefined, { name: uploaded.fileName, chars: uploaded.characters.toLocaleString() })}</span></p> : null}
            {uploaded ? <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('knowledge.uploadDone')}</p> : null}
            {uploadError ? <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">{uploadError}</p> : null}
          </div>
          <TextInput className="mt-4" label={t('knowledge.documentTitle')} value={title} onChange={setTitle} />
          <label className="mt-4 block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="knowledge-content">{t('knowledge.content')}<textarea id="knowledge-content" className="mt-2 min-h-[16rem] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base leading-6 text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" maxLength={512000} value={content} onChange={(event) => setContent(event.target.value)} /></label>
          {error || save.isError ? <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200" role="alert">{error || getError(save.error, t)}</p> : null}
          <Button className="mt-5 w-full sm:w-auto" loading={save.isPending} loadingText={t('knowledge.indexing')} type="submit"><FileUp aria-hidden="true" className="h-4 w-4" /> {documentId ? t('knowledge.reindex') : t('knowledge.ingest')}</Button>
        </form>

        <aside className="space-y-5">
          <details className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"><summary className="flex cursor-pointer list-none items-center gap-2 text-base font-semibold text-slate-950 dark:text-white"><RefreshCw aria-hidden="true" className="h-4 w-4" /> {t('knowledge.manageDocuments')}</summary><label className="mt-4 block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="knowledge-document-id">{t('knowledge.documentId')}<input id="knowledge-document-id" className="mt-2 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-slate-950 dark:text-white" min={1} type="number" value={documentId} onChange={(event) => setDocumentId(event.target.value)} /></label>{Number(documentId) > 0 ? <div className="mt-4"><NumberInput label={t('knowledge.version')} value={version} onChange={setVersion} /></div> : null}<Button className="mt-4 w-full" disabled={Number(documentId) <= 0} loading={revoke.isPending} variant="danger" onClick={() => setRevokeConfirmationOpen(true)}><Trash2 aria-hidden="true" className="h-4 w-4" /> {t('knowledge.revoke')}</Button>{revoke.isError ? <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">{getError(revoke.error, t)}</p> : null}</details>
          {lastResult ? <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><h2 className="font-semibold">{t('knowledge.indexed')}</h2><dl className="mt-3 grid grid-cols-2 gap-2"><dt>{t('knowledge.documentId')}</dt><dd className="break-all font-semibold text-right">{lastResult.documentId}</dd><dt>{t('knowledge.storage')}</dt><dd className="break-all font-semibold text-right">{lastResult.namespace}</dd><dt>{t('knowledge.chunks')}</dt><dd className="font-semibold text-right">{lastResult.chunkCount}</dd><dt>{t('knowledge.version')}</dt><dd className="font-semibold text-right">{lastResult.version}</dd></dl><Button className="mt-4 w-full" type="button" variant="outline" onClick={startNewDocument}>{t('knowledge.newDocument')}</Button></section> : null}
        </aside>
      </div>
      <ConfirmDialog
        confirmLabel={t('knowledge.uploadReplace')}
        isOpen={Boolean(pendingUpload)}
        message={t('knowledge.uploadReplaceMessage')}
        onCancel={() => setPendingUpload(null)}
        onConfirm={() => { if (pendingUpload) applyUpload(pendingUpload); setPendingUpload(null); }}
        title={t('knowledge.uploadReplaceTitle')}
        variant="primary"
      />
      <ConfirmDialog
        confirmLabel={t('knowledge.revokeConfirmLabel')}
        isOpen={revokeConfirmationOpen}
        isPending={revoke.isPending}
        message={t('knowledge.revokeConfirm')}
        onCancel={() => setRevokeConfirmationOpen(false)}
        onConfirm={() => revoke.mutate(undefined, { onSuccess: () => setRevokeConfirmationOpen(false) })}
        title={t('knowledge.revokeTitle')}
      />
    </section>
  );
}

function TextInput({ className = '', disabled = false, label, min, onChange, placeholder, type = 'text', value }: { className?: string; disabled?: boolean; label: string; min?: number; onChange: (value: string) => void; placeholder?: string; type?: 'text' | 'number'; value: string }) { const id = `knowledge-${label.toLowerCase().replace(/\s+/g, '-')}`; return <label className={`block text-sm font-semibold text-slate-700 dark:text-slate-200 ${className}`} htmlFor={id}>{label}<input id={id} className="mt-2 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base text-slate-950 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:disabled:bg-slate-800" disabled={disabled} min={min} placeholder={placeholder} type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label>; }
function NumberInput({ label, onChange, value }: { label: string; onChange: (value: string) => void; value: string }) { return <TextInput label={label} min={1} type="number" value={value} onChange={onChange} />; }
function Select({ disabled = false, label, onChange, options, placeholder, value }: { disabled?: boolean; label: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; placeholder?: string; value: string }) { const id = `knowledge-${label.toLowerCase().replace(/\s+/g, '-')}`; return <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor={id}>{label}<select id={id} className="mt-2 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base text-slate-950 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:disabled:bg-slate-800" disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)}>{placeholder ? <option value="">{placeholder}</option> : null}{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>; }
