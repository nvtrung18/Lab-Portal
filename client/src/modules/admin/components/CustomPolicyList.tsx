import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button, ConfirmDialog, Modal } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { CustomPolicy, CustomPolicySection, CustomPolicyType } from '../api';

export const MAX_CUSTOM_POLICIES = 50;
const MAX_NAME = 100;
const MAX_VALUE = 500;
const MAX_UNIT = 30;
const MAX_DESCRIPTION = 300;
const TYPES: CustomPolicyType[] = ['NUMBER', 'BOOLEAN', 'TEXT'];

const inputClass =
  'h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-900 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100 dark:focus:border-teal-400 dark:focus:bg-slate-900';

interface Draft {
  id: string | null;
  name: string;
  valueType: CustomPolicyType;
  value: string;
  unit: string;
  description: string;
}

const emptyDraft = (): Draft => ({ id: null, name: '', valueType: 'NUMBER', value: '', unit: '', description: '' });

function isValidNumber(value: string) {
  return value.trim() !== '' && value.trim().length <= 40 && Number.isFinite(Number(value));
}

/**
 * Chính sách bổ sung của một nhóm: thêm, sửa, xóa. Thay đổi chỉ nằm trong form cho tới khi bấm "Lưu cấu hình";
 * backend hiện chỉ lưu lại chứ chưa áp dụng các mục này.
 */
export function CustomPolicyList({
  onChange,
  policies,
  section,
}: {
  onChange: (next: CustomPolicy[]) => void;
  policies: CustomPolicy[];
  section: CustomPolicySection;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<CustomPolicy | null>(null);
  const items = policies.filter((policy) => policy.section === section);
  const typeLabel = (type: CustomPolicyType) =>
    t(type === 'NUMBER' ? 'adminConfig.custom.typeNumber' : type === 'BOOLEAN' ? 'adminConfig.custom.typeBoolean' : 'adminConfig.custom.typeText');
  const valueText = (policy: CustomPolicy) =>
    policy.valueType === 'BOOLEAN'
      ? t(policy.value === 'true' ? 'adminConfig.custom.on' : 'adminConfig.custom.off')
      : [policy.value, policy.unit].filter(Boolean).join(' ') || '—';

  const openAdd = () => {
    setError('');
    setDraft(emptyDraft());
  };
  const openEdit = (policy: CustomPolicy) => {
    setError('');
    setDraft({
      id: policy.id,
      name: policy.name,
      valueType: policy.valueType,
      value: policy.value,
      unit: policy.unit ?? '',
      description: policy.description ?? '',
    });
  };

  const submit = () => {
    if (!draft) return;
    const name = draft.name.trim();
    const value = draft.value.trim();
    if (!name || name.length > MAX_NAME) return setError(t('adminConfig.custom.errorName'));
    if (draft.valueType === 'NUMBER' && !isValidNumber(value)) return setError(t('adminConfig.custom.errorNumber'));
    if (draft.valueType === 'TEXT' && value.length > MAX_VALUE) return setError(t('adminConfig.custom.errorLong'));
    if (draft.unit.length > MAX_UNIT || draft.description.length > MAX_DESCRIPTION) {
      return setError(t('adminConfig.custom.errorLong'));
    }
    if (draft.id === null && policies.length >= MAX_CUSTOM_POLICIES) return setError(t('adminConfig.custom.errorMax'));

    const next: CustomPolicy = {
      id: draft.id ?? crypto.randomUUID(),
      section,
      name,
      valueType: draft.valueType,
      value: draft.valueType === 'BOOLEAN' ? (value === 'true' ? 'true' : 'false') : value,
      unit: draft.unit.trim() || null,
      description: draft.description.trim() || null,
    };
    onChange(draft.id === null ? [...policies, next] : policies.map((policy) => (policy.id === draft.id ? next : policy)));
    setDraft(null);
  };

  return (
    <div className="mt-5 border-t border-dashed border-slate-200 pt-4 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('adminConfig.custom.title')}</h3>
        </div>
        <Button size="sm" variant="outline" onClick={openAdd}>
          <Plus className="h-4 w-4" />
          {t('adminConfig.custom.add')}
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">{t('adminConfig.custom.empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {items.map((policy) => (
            <li key={policy.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{policy.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {typeLabel(policy.valueType)}
                  {policy.description ? ` · ${policy.description}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {valueText(policy)}
                </span>
                <Button size="sm" variant="outline" className="h-10 w-10 shrink-0 p-0" aria-label={`${t('adminConfig.custom.edit')}: ${policy.name}`} title={t('adminConfig.custom.edit')} onClick={() => openEdit(policy)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="dangerOutline" className="h-10 w-10 shrink-0 p-0" aria-label={`${t('adminConfig.custom.delete')}: ${policy.name}`} title={t('adminConfig.custom.delete')} onClick={() => setDeleting(policy)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <Modal
          title={t(draft.id === null ? 'adminConfig.custom.addTitle' : 'adminConfig.custom.editTitle')}
          size="md"
          onClose={() => setDraft(null)}
        >
          <form
            className="mt-2 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('adminConfig.custom.name')}</span>
              <input autoFocus className={inputClass} maxLength={MAX_NAME} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('adminConfig.custom.type')}</span>
                <select
                  className={inputClass}
                  value={draft.valueType}
                  onChange={(event) => {
                    const valueType = event.target.value as CustomPolicyType;
                    setDraft({ ...draft, valueType, value: valueType === 'BOOLEAN' ? 'true' : '' });
                  }}
                >
                  {TYPES.map((type) => (
                    <option key={type} value={type}>{typeLabel(type)}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('adminConfig.custom.value')}</span>
                {draft.valueType === 'BOOLEAN' ? (
                  <select className={inputClass} value={draft.value === 'true' ? 'true' : 'false'} onChange={(event) => setDraft({ ...draft, value: event.target.value })}>
                    <option value="true">{t('adminConfig.custom.on')}</option>
                    <option value="false">{t('adminConfig.custom.off')}</option>
                  </select>
                ) : (
                  <input
                    className={inputClass}
                    inputMode={draft.valueType === 'NUMBER' ? 'decimal' : undefined}
                    maxLength={draft.valueType === 'NUMBER' ? 40 : MAX_VALUE}
                    value={draft.value}
                    onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                  />
                )}
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('adminConfig.custom.unit')}</span>
              <input className={inputClass} maxLength={MAX_UNIT} value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('adminConfig.custom.description')}</span>
              <textarea
                className="min-h-20 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100"
                maxLength={MAX_DESCRIPTION}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            {error ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>{t('common.cancel')}</Button>
              <Button type="submit" size="sm">{t(draft.id === null ? 'adminConfig.custom.confirmAdd' : 'adminConfig.custom.confirmUpdate')}</Button>
            </div>
          </form>
        </Modal>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title={t('adminConfig.custom.deleteTitle')}
        message={t('adminConfig.custom.deleteMessage').replace('{name}', deleting?.name ?? '')}
        confirmLabel={t('adminConfig.custom.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onChange(policies.filter((policy) => policy.id !== deleting.id));
          setDeleting(null);
        }}
      />
    </div>
  );
}
