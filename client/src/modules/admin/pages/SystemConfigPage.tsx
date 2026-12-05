import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { SlidersHorizontal } from 'lucide-react';

import { Button, EmptyState, ErrorState, LoadingState, PageHeader as PortalPageHeader, toast } from '../../../shared/components';
import { useSaveShortcut } from '../../../shared/hooks';
import { useI18n } from '../../../shared/i18n';
import { CustomPolicyList, MAX_CUSTOM_POLICIES } from '../components';
import { useSystemConfig, useUpdateSystemConfig } from '../hooks';
import type { CustomPolicy, CustomPolicySection, SystemConfig } from '../api';

const defaultConfig: SystemConfig = {
  account: {
    requireEmailVerification: true,
    defaultRegisterRole: 'STUDENT',
    maxLoginAttempts: 5,
  },
  lab: {
    oneManagerOneLab: true,
    hideInactiveLabsFromStudent: true,
    disableApplyForInactiveLab: true,
    disableBookingForInactiveLab: true,
  },
  booking: {
    checkinWindowMinutes: 10,
    cancelBeforeMinutes: 30,
    hidePastSlots: true,
    hideCancelledSlots: true,
  },
  upload: {
    reportMaxSizeMb: 10,
    productMaxSizeMb: 50,
    reportAllowedTypes: ['pdf', 'doc', 'docx'],
    productAllowedTypes: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'zip', 'mp4'],
  },
  research: {
    evaluationMaxScore: 10,
    requireApprovedReportBeforeTaskDone: true,
    requireLeaderReviewBeforeManagerReview: true,
    allowMemberPersonalProductUpload: true,
  },
  ai: { enabled: true, maxRequestsPerDay: 100, maxContextTokens: 8192 },
  face: { enabled: true, confidenceThreshold: 0.8, livenessThreshold: 0.8 },
  qrFallback: { enabled: true, tokenTtlSeconds: 300 },
  notification: { enabled: true, maxPageSize: 100 },
  retention: { notificationDays: 90, aiUsageLogDays: 180, faceCheckinLogDays: 180, auditLogDays: 365 },
  operational: { maxPageSize: 100, includeFailureReasonCodes: true },
  customPolicies: [],
};

/** Server cũ chưa có trường này: luôn coi là danh sách rỗng để so sánh "có thay đổi" không bị lệch. */
function withCustomPolicies(config: SystemConfig): SystemConfig {
  return { ...config, customPolicies: config.customPolicies ?? [] };
}

/** Thứ tự hiển thị các nhóm; dùng cả cho thanh đi nhanh và id của từng nhóm. */
const CONFIG_SECTIONS = [
  'adminConfig.accountPolicy',
  'adminConfig.labPolicy',
  'adminConfig.bookingPolicy',
  'adminConfig.uploadPolicy',
  'adminConfig.researchPolicy',
  'adminConfig.aiPolicy',
  'adminConfig.facePolicy',
  'adminConfig.qrPolicy',
  'adminConfig.retentionPolicy',
  'adminConfig.operationalPolicy',
] as const;

function localizeConfigLabel(t: ReturnType<typeof useI18n>['t'], value: string) {
  return t(value);
}

function parseTypes(value: string) {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

function formatTypes(value: string[]) {
  return value.join(', ');
}

function validateConfig(config: SystemConfig, t: ReturnType<typeof useI18n>['t']) {
  const errors: string[] = [];

  if (config.account.maxLoginAttempts < 1) {
    errors.push(t('adminConfig.validation.maxLoginAttempts'));
  }
  if (config.booking.checkinWindowMinutes <= 0) {
    errors.push(t('adminConfig.validation.checkinWindow'));
  }
  if (config.booking.cancelBeforeMinutes < 0) {
    errors.push(t('adminConfig.validation.cancelBefore'));
  }
  if (config.upload.reportMaxSizeMb <= 0) {
    errors.push(t('adminConfig.validation.reportSize'));
  }
  if (config.upload.productMaxSizeMb <= 0) {
    errors.push(t('adminConfig.validation.productSize'));
  }
  if (config.upload.reportAllowedTypes.length === 0) {
    errors.push(t('adminConfig.validation.reportTypes'));
  }
  if (config.upload.productAllowedTypes.length === 0) {
    errors.push(t('adminConfig.validation.productTypes'));
  }
  if (config.research.evaluationMaxScore <= 0) {
    errors.push(t('adminConfig.validation.score'));
  }
  if (config.ai.maxRequestsPerDay < 1 || config.ai.maxContextTokens < 1) {
    errors.push(t('adminConfig.validation.aiLimits'));
  }
  if (config.face.confidenceThreshold < 0 || config.face.confidenceThreshold > 1 || config.face.livenessThreshold < 0 || config.face.livenessThreshold > 1) {
    errors.push(t('adminConfig.validation.faceThresholds'));
  }
  if (config.qrFallback.tokenTtlSeconds < 1 || config.qrFallback.tokenTtlSeconds > 86400) {
    errors.push(t('adminConfig.validation.qrTtl'));
  }
  if (config.notification.maxPageSize < 1 || config.notification.maxPageSize > 100 || config.operational.maxPageSize < 1 || config.operational.maxPageSize > 100) {
    errors.push(t('adminConfig.validation.pageSize'));
  }
  if (Object.values(config.retention).some((days) => days < 1 || days > 3650)) {
    errors.push(t('adminConfig.validation.retention'));
  }
  if ((config.customPolicies?.length ?? 0) > MAX_CUSTOM_POLICIES) {
    errors.push(t('adminConfig.custom.errorMax'));
  }

  return errors;
}

export function SystemConfigPage() {
  const { t } = useI18n();
  const { data, isError, isLoading, refetch } = useSystemConfig();
  const updateMutation = useUpdateSystemConfig();
  const [form, setForm] = useState<SystemConfig>(defaultConfig);
  const [reportTypes, setReportTypes] = useState(formatTypes(defaultConfig.upload.reportAllowedTypes));
  const [productTypes, setProductTypes] = useState(formatTypes(defaultConfig.upload.productAllowedTypes));
  const [errors, setErrors] = useState<string[]>([]);
  // Bản đã lưu gần nhất (từ server), dùng để biết có thay đổi chưa lưu và để hủy thay đổi.
  const [baseline, setBaseline] = useState<SystemConfig>(defaultConfig);

  useEffect(() => {
    if (!data) {
      return;
    }

    const loaded = withCustomPolicies(data);
    setBaseline(loaded);
    setForm(loaded);
    setReportTypes(formatTypes(data.upload.reportAllowedTypes));
    setProductTypes(formatTypes(data.upload.productAllowedTypes));
    setErrors([]);
  }, [data]);

  const normalizedForm = useMemo<SystemConfig>(
    () => ({
      ...form,
      upload: {
        ...form.upload,
        reportAllowedTypes: parseTypes(reportTypes),
        productAllowedTypes: parseTypes(productTypes),
      },
    }),
    [form, productTypes, reportTypes],
  );

  const dirty = useMemo(
    () => JSON.stringify(normalizedForm) !== JSON.stringify(baseline),
    [normalizedForm, baseline],
  );

  const discardChanges = () => {
    setForm(baseline);
    setReportTypes(formatTypes(baseline.upload.reportAllowedTypes));
    setProductTypes(formatTypes(baseline.upload.productAllowedTypes));
    setErrors([]);
  };

  const setCustomPolicies = (next: CustomPolicy[]) => setForm((current) => ({ ...current, customPolicies: next }));
  const custom = (section: CustomPolicySection) => (
    <CustomPolicyList section={section} policies={form.customPolicies ?? []} onChange={setCustomPolicies} />
  );

  const updateNumber = (
    section: 'account' | 'booking' | 'upload' | 'research' | 'ai' | 'face' | 'qrFallback' | 'notification' | 'retention' | 'operational',
    field: string,
    value: string,
  ) => {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [field]: Number(value),
      },
    }));
  };

  const updateBoolean = (
    section: 'account' | 'lab' | 'booking' | 'research' | 'ai' | 'face' | 'qrFallback' | 'notification' | 'operational',
    field: string,
    value: boolean,
  ) => {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [field]: value,
      },
    }));
  };

  const handleSubmit = () => {
    const nextErrors = validateConfig(normalizedForm, t);
    setErrors(nextErrors);

    if (nextErrors.length > 0) {
      return;
    }

    updateMutation.mutate(normalizedForm, {
      onSuccess: (response) => {
        const saved = withCustomPolicies(response);
        setBaseline(saved);
        setForm(saved);
        setReportTypes(formatTypes(saved.upload.reportAllowedTypes));
        setProductTypes(formatTypes(saved.upload.productAllowedTypes));
      },
    });
  };

  useSaveShortcut(() => {
    if (dirty && !updateMutation.isPending) handleSubmit();
    else if (!dirty) toast.info(t('adminConfig.noChanges'));
  }, Boolean(data));

  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <PageHeader />
        <div className="mt-6">
          <LoadingState>{t('adminConfig.loading')}</LoadingState>
        </div>
      </section>
    );
  }

  if (isError) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <PageHeader />
        <ErrorState className="mt-6" onRetry={() => void refetch()}>
          {t('adminConfig.loadError')}
        </ErrorState>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <PageHeader />
        <EmptyState className="mt-6">
          {t('adminConfig.empty')}
        </EmptyState>
      </section>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader />

      <div
        role="toolbar"
        aria-label={t('adminConfig.title')}
        className="sticky top-20 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white/95 px-5 py-3 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
      >
        <p role="status" className={`inline-flex items-center gap-2 text-sm font-semibold ${dirty ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200'}`}>
          <span aria-hidden className={`h-2 w-2 rounded-full ${dirty ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {dirty ? t('adminConfig.dirty') : t('adminConfig.clean')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={!dirty || updateMutation.isPending} onClick={discardChanges}>
            {t('adminConfig.discard')}
          </Button>
          <Button
            size="sm"
            title="Ctrl+S"
            disabled={!dirty}
            loading={updateMutation.isPending}
            loadingText={t('adminConfig.saving')}
            onClick={handleSubmit}
          >
            {t('adminConfig.save')}
          </Button>
        </div>
      </div>

      <nav aria-label={t('adminConfig.sections')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {CONFIG_SECTIONS.map((section) => (
          <button
            key={section}
            type="button"
            className="shrink-0 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-teal-500 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            onClick={() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {t(section)}
          </button>
        ))}
      </nav>

      {errors.length > 0 ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
          <p className="font-semibold">{t('adminConfig.validationTitle')}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-6">
        <ConfigSection title="adminConfig.accountPolicy" extra={custom('account')}>
          <ToggleField
            checked={form.account.requireEmailVerification}
            label="adminConfig.requireEmailVerification"
            onChange={(value) => updateBoolean('account', 'requireEmailVerification', value)}
          />
          <SelectField
            label="adminConfig.defaultRegisterRole"
            value={form.account.defaultRegisterRole}
            options={[{ label: 'adminConfig.student', value: 'STUDENT' }]}
            onChange={() => undefined}
          />
          <NumberField
            label="adminConfig.maxLoginAttempts"
            min={1}
            value={form.account.maxLoginAttempts}
            onChange={(value) => updateNumber('account', 'maxLoginAttempts', value)}
          />
        </ConfigSection>

        <ConfigSection title="adminConfig.labPolicy" extra={custom('lab')}>
          <ToggleField
            checked={form.lab.oneManagerOneLab}
            label="adminConfig.oneManagerOneLab"
            onChange={(value) => updateBoolean('lab', 'oneManagerOneLab', value)}
          />
          <ToggleField
            checked={form.lab.hideInactiveLabsFromStudent}
            label="adminConfig.hideInactiveLabs"
            onChange={(value) => updateBoolean('lab', 'hideInactiveLabsFromStudent', value)}
          />
          <ToggleField
            checked={form.lab.disableApplyForInactiveLab}
            label="adminConfig.disableApplyInactiveLab"
            onChange={(value) => updateBoolean('lab', 'disableApplyForInactiveLab', value)}
          />
          <ToggleField
            checked={form.lab.disableBookingForInactiveLab}
            label="adminConfig.disableBookingInactiveLab"
            onChange={(value) => updateBoolean('lab', 'disableBookingForInactiveLab', value)}
          />
        </ConfigSection>

        <ConfigSection title="adminConfig.bookingPolicy" extra={custom('booking')}>
          <NumberField
            label="adminConfig.checkinWindow"
            min={1}
            value={form.booking.checkinWindowMinutes}
            onChange={(value) => updateNumber('booking', 'checkinWindowMinutes', value)}
          />
          <NumberField
            label="adminConfig.cancelBefore"
            min={0}
            value={form.booking.cancelBeforeMinutes}
            onChange={(value) => updateNumber('booking', 'cancelBeforeMinutes', value)}
          />
          <ToggleField
            checked={form.booking.hidePastSlots}
            label="adminConfig.hidePastSlots"
            onChange={(value) => updateBoolean('booking', 'hidePastSlots', value)}
          />
          <ToggleField
            checked={form.booking.hideCancelledSlots}
            label="adminConfig.hideCancelledSlots"
            onChange={(value) => updateBoolean('booking', 'hideCancelledSlots', value)}
          />
        </ConfigSection>

        <ConfigSection title="adminConfig.uploadPolicy" extra={custom('upload')}>
          <NumberField
            label="adminConfig.reportMaxSize"
            min={1}
            value={form.upload.reportMaxSizeMb}
            onChange={(value) => updateNumber('upload', 'reportMaxSizeMb', value)}
          />
          <NumberField
            label="adminConfig.productMaxSize"
            min={1}
            value={form.upload.productMaxSizeMb}
            onChange={(value) => updateNumber('upload', 'productMaxSizeMb', value)}
          />
          <TextField
            label="adminConfig.reportTypes"
            value={reportTypes}
            onChange={setReportTypes}
          />
          <TextField
            label="adminConfig.productTypes"
            value={productTypes}
            onChange={setProductTypes}
          />
        </ConfigSection>

        <ConfigSection title="adminConfig.researchPolicy" extra={custom('research')}>
          <NumberField
            label="adminConfig.evaluationMaxScore"
            min={1}
            value={form.research.evaluationMaxScore}
            onChange={(value) => updateNumber('research', 'evaluationMaxScore', value)}
          />
          <ToggleField
            checked={form.research.requireApprovedReportBeforeTaskDone}
            label="adminConfig.requireApprovedReport"
            onChange={(value) => updateBoolean('research', 'requireApprovedReportBeforeTaskDone', value)}
          />
          <ToggleField
            checked={form.research.requireLeaderReviewBeforeManagerReview}
            label="adminConfig.requireLeaderReview"
            onChange={(value) => updateBoolean('research', 'requireLeaderReviewBeforeManagerReview', value)}
          />
          <ToggleField
            checked={form.research.allowMemberPersonalProductUpload}
            label="adminConfig.allowPersonalProduct"
            onChange={(value) => updateBoolean('research', 'allowMemberPersonalProductUpload', value)}
          />
        </ConfigSection>

        <ConfigSection title="adminConfig.aiPolicy" extra={custom('ai')}>
          <ToggleField checked={form.ai.enabled} label="adminConfig.aiEnabled" onChange={(value) => updateBoolean('ai', 'enabled', value)} />
          <NumberField label="adminConfig.aiRequests" min={1} value={form.ai.maxRequestsPerDay} onChange={(value) => updateNumber('ai', 'maxRequestsPerDay', value)} />
          <NumberField label="adminConfig.aiContext" min={1} value={form.ai.maxContextTokens} onChange={(value) => updateNumber('ai', 'maxContextTokens', value)} />
        </ConfigSection>

        <ConfigSection title="adminConfig.facePolicy" extra={custom('face')}>
          <ToggleField checked={form.face.enabled} label="adminConfig.faceEnabled" onChange={(value) => updateBoolean('face', 'enabled', value)} />
          <NumberField label="adminConfig.faceConfidence" min={0} max={1} step={0.01} value={form.face.confidenceThreshold} onChange={(value) => updateNumber('face', 'confidenceThreshold', value)} />
          <NumberField label="adminConfig.faceLiveness" min={0} max={1} step={0.01} value={form.face.livenessThreshold} onChange={(value) => updateNumber('face', 'livenessThreshold', value)} />
        </ConfigSection>

        <ConfigSection title="adminConfig.qrPolicy" extra={custom('qrFallback')}>
          <ToggleField checked={form.qrFallback.enabled} label="adminConfig.qrEnabled" onChange={(value) => updateBoolean('qrFallback', 'enabled', value)} />
          <NumberField label="adminConfig.qrTtl" min={1} max={86400} value={form.qrFallback.tokenTtlSeconds} onChange={(value) => updateNumber('qrFallback', 'tokenTtlSeconds', value)} />
          <ToggleField checked={form.notification.enabled} label="adminConfig.notificationsEnabled" onChange={(value) => updateBoolean('notification', 'enabled', value)} />
          <NumberField label="adminConfig.notificationPageSize" min={1} max={100} value={form.notification.maxPageSize} onChange={(value) => updateNumber('notification', 'maxPageSize', value)} />
        </ConfigSection>

        <ConfigSection title="adminConfig.retentionPolicy" extra={custom('retention')}>
          <NumberField label="adminConfig.retentionNotifications" min={1} max={3650} value={form.retention.notificationDays} onChange={(value) => updateNumber('retention', 'notificationDays', value)} />
          <NumberField label="adminConfig.retentionAiLogs" min={1} max={3650} value={form.retention.aiUsageLogDays} onChange={(value) => updateNumber('retention', 'aiUsageLogDays', value)} />
          <NumberField label="adminConfig.retentionFaceLogs" min={1} max={3650} value={form.retention.faceCheckinLogDays} onChange={(value) => updateNumber('retention', 'faceCheckinLogDays', value)} />
          <NumberField label="adminConfig.retentionAuditLogs" min={1} max={3650} value={form.retention.auditLogDays} onChange={(value) => updateNumber('retention', 'auditLogDays', value)} />
        </ConfigSection>

        <ConfigSection title="adminConfig.operationalPolicy" extra={custom('operational')}>
          <NumberField label="adminConfig.operationalPageSize" min={1} max={100} value={form.operational.maxPageSize} onChange={(value) => updateNumber('operational', 'maxPageSize', value)} />
          <ToggleField checked={form.operational.includeFailureReasonCodes} label="adminConfig.failureReasonCodes" onChange={(value) => updateBoolean('operational', 'includeFailureReasonCodes', value)} />
        </ConfigSection>
      </div>
    </div>
  );
}

function PageHeader() {
  const { t } = useI18n();

  return <PortalPageHeader icon={SlidersHorizontal} title={t('adminConfig.title')} />;
}

function ConfigSection({ children, extra, title }: { children: ReactNode; extra?: ReactNode; title: string }) {
  const { t } = useI18n();

  return (
    <section id={title} className="min-w-0 scroll-mt-44 rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">{localizeConfigLabel(t, title)}</h2>
      <div className="mt-4 grid min-w-0 items-end gap-4 lg:grid-cols-2">{children}</div>
      {extra}
    </section>
  );
}

function ToggleField({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  const { t } = useI18n();

  return (
    <label className="flex min-h-11 min-w-0 items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-2 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-950/70 cursor-pointer">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{localizeConfigLabel(t, label)}</span>
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          checked={checked}
          className="peer sr-only"
          role="switch"
          type="checkbox"
          onChange={(event) => onChange(event.target.checked)}
        />
        <span aria-hidden className="h-6 w-11 rounded-full bg-slate-300 transition-colors peer-checked:bg-teal-600 peer-focus-visible:ring-2 peer-focus-visible:ring-teal-500 peer-focus-visible:ring-offset-2 dark:bg-slate-600" />
        <span aria-hidden className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function NumberField({
  label,
  max,
  min,
  onChange,
  step,
  value,
}: {
  label: string;
  max?: number;
  min: number;
  onChange: (value: string) => void;
  step?: number;
  value: number;
}) {
  const { t } = useI18n();

  return (
    <label className="space-y-1.5 block">
      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{localizeConfigLabel(t, label)}</span>
      <input
        className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-900 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100 dark:focus:border-teal-400 dark:focus:bg-slate-900"
        min={min}
        max={max}
        step={step}
        type="number"
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function TextField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const { t } = useI18n();

  return (
    <label className="space-y-1.5 block">
      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{localizeConfigLabel(t, label)}</span>
      <input
        className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-900 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100 dark:focus:border-teal-400 dark:focus:bg-slate-900"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectField({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  options: Array<{ label: string; value: string }>;
  value: string;
}) {
  const { t } = useI18n();

  return (
    <label className="space-y-1.5 block">
      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{localizeConfigLabel(t, label)}</span>
      <select
        className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm font-medium text-slate-700 transition focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-200 dark:focus:border-teal-400 dark:focus:bg-slate-900"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {localizeConfigLabel(t, option.label)}
          </option>
        ))}
      </select>
    </label>
  );
}
