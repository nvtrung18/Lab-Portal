import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { useEffect, useId, useMemo, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, Modal } from '../../../shared/components';
import type { Response } from '../../../shared/types';
import { useI18n, translateBackendMessage } from '../../../shared/i18n';
import { useApplyLab } from '../hooks';

type ApplyFormValues = { cvUrl?: string };

interface ApplyModalProps {
  projectId: number | null;
  projectTitle?: string;
  onClose: () => void;
}

const MAX_CV_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_CV_EXTENSIONS = ['pdf', 'doc', 'docx'];

function getErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    const response = error.response?.data as Partial<Response<unknown>> | undefined;
    return translateBackendMessage(response?.message, undefined) ?? fallback;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}

function formatFileSize(size: number) {
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function validateCvFile(file: File, t: ReturnType<typeof useI18n>['t']) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (!ALLOWED_CV_EXTENSIONS.includes(extension)) {
    return t('validation.fileType');
  }

  if (file.size > MAX_CV_FILE_SIZE) {
    return t('validation.reportFileSize');
  }

  return null;
}

export function ApplyModal({ projectId, onClose }: ApplyModalProps) {
  const { t } = useI18n();
  const formId = useId();
  const applyMutation = useApplyLab();
  const applySchema = useMemo(() => z.object({
    cvUrl: z
      .string()
      .trim()
      .optional()
      .refine((value) => !value || /^https?:\/\/.+/i.test(value), t('lab.apply.invalidCvUrl')),
  }), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ApplyFormValues>({
    resolver: zodResolver(applySchema),
    defaultValues: {
      cvUrl: '',
    },
  });

  useEffect(() => {
    if (projectId) {
      reset({ cvUrl: '' });
      setServerError(null);
      setSelectedFile(null);
      setFileError(null);
      setFileInputKey((value) => value + 1);
    }
  }, [projectId, reset]);

  if (!projectId) {
    return null;
  }

  const cvUrlValue = watch('cvUrl')?.trim() ?? '';
  const hasCvPayload = Boolean(cvUrlValue) || Boolean(selectedFile);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setServerError(null);

    if (!file) {
      setSelectedFile(null);
      setFileError(null);
      return;
    }

    const validationError = validateCvFile(file, t);
    if (validationError) {
      setSelectedFile(null);
      setFileError(validationError);
      event.target.value = '';
      return;
    }

    setSelectedFile(file);
    setFileError(null);
  };

  const onSubmit = async (values: ApplyFormValues) => {
    setServerError(null);

    try {
      const cvUrl = values.cvUrl?.trim() ?? '';

      if (!cvUrl && !selectedFile) {
        setServerError(t('validation.required'));
        return;
      }

      await applyMutation.mutateAsync({
        projectId,
        cvUrl: cvUrl || undefined,
        cvFile: selectedFile,
      });
      reset({ cvUrl: '' });
      setSelectedFile(null);
      setFileError(null);
      onClose();
    } catch (error) {
      setServerError(getErrorMessage(error, t('lab.apply.failed')));
    }
  };

  return (
    <Modal
      footer={(
        <>
          <Button disabled={applyMutation.isPending} onClick={onClose} variant="outline">
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!hasCvPayload || Boolean(fileError)}
            loading={applyMutation.isPending}
            loadingText={t('lab.apply.submitting')}
            form={formId}
            type="submit"
          >
            {t('lab.apply.submit')}
          </Button>
        </>
      )}
      onClose={onClose}
      size="md"
      title={t('lab.apply.submitTitle')}
    >
      <form id={formId} className="space-y-5" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label
            className="block text-sm font-medium text-slate-700"
            htmlFor="cvUrl"
          >
            {t('lab.apply.cvUrl')}
          </label>
          <input
            id="cvUrl"
            className="mt-2 block min-h-11 w-full rounded-md border border-slate-300 px-3 py-2 text-base text-slate-950 shadow-sm outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            placeholder="https://drive.google.com/..."
            disabled={applyMutation.isPending}
            {...register('cvUrl')}
          />
          {errors.cvUrl ? (
            <p className="mt-2 text-sm text-red-600">{errors.cvUrl.message}</p>
          ) : null}
        </div>

        <div>
          <label
            className="block text-sm font-medium text-slate-700"
            htmlFor="cvFile"
          >
            {t('lab.apply.cvFile')}
          </label>
          <input
            key={fileInputKey}
            id="cvFile"
            type="file"
            accept=".pdf,.doc,.docx"
            className="mt-2 block min-h-11 w-full rounded-md border border-slate-300 px-3 py-2 text-base text-slate-950 shadow-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white disabled:cursor-not-allowed disabled:bg-slate-50"
            disabled={applyMutation.isPending}
            onChange={handleFileChange}
          />
          {selectedFile ? (
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="break-all font-medium text-slate-950">{selectedFile.name}</span>
              <span className="ml-2 text-slate-500">
                ({formatFileSize(selectedFile.size)})
              </span>
            </div>
          ) : null}
          {fileError ? (
            <p className="mt-2 text-sm text-red-600">{fileError}</p>
          ) : null}
        </div>

        {serverError ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </div>
        ) : null}

      </form>
    </Modal>
  );
}
