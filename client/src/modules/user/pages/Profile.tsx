import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { FolderKanban, Mail, Pencil, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import { roleLabelKey } from '../../../shared/auth/permissions';
import { Badge, Button, ErrorState, toast } from '../../../shared/components';
import { translate, translateBackendMessage, useI18n, type Locale } from '../../../shared/i18n';
import type { Response } from '../../../shared/types';
import { InfoTile, SectionCard } from '../../research/components/DetailKit';
import { useCurrentUser, useUpdateProfile } from '../hooks';
import { FaceProfilePage } from '../../face/pages';

function createProfileSchema(locale: Locale) {
  return z.object({
    fullName: z.string().trim().min(1, translate('validation.required', locale)).max(100, translate('validation.fullNameMax', locale)),
    phone: z
      .string()
      .trim()
      .regex(/^[+]?[0-9]{10,15}$/, translate('validation.phone', locale))
      .or(z.literal('')),
    avatarUrl: z
      .string()
      .trim()
      .url(translate('validation.avatarUrl', locale))
      .or(z.literal('')),
  });
}

type ProfileFormValues = z.infer<ReturnType<typeof createProfileSchema>>;

function getApiErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    const response = error.response?.data as Partial<Response<unknown>> | undefined;
    return translateBackendMessage(response?.message) ?? fallback;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}

/** Vai trò hiện hành dùng chung bảng nhãn với các trang khác; vai trò cũ giữ nhãn riêng. */
const CURRENT_ROLES = ['ROOT', 'ADMIN', 'LAB_HEAD', 'PROJECT_APPROVER', 'PROJECT_LEAD', 'FACILITY_MANAGER'];
/** Người giữ một trong các vai trò này là quản lý: không đăng ký khuôn mặt để check-in. */
const DUTY_ROLES = [...CURRENT_ROLES, 'LAB_MANAGER'];

function normalizeRole(role: string) {
  return role.replace(/^ROLE_/, '');
}

function formatRole(role: string, locale: Locale) {
  const normalizedRole = normalizeRole(role);
  if (CURRENT_ROLES.includes(normalizedRole)) return translate(roleLabelKey(normalizedRole), locale);
  return normalizedRole === 'LAB_MANAGER'
    ? translate('layout.managerRole', locale)
    : normalizedRole === 'STUDENT'
      ? translate('layout.studentRole', locale)
      : normalizedRole;
}

const INPUT_CLASS = 'mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white';

export function ProfilePage() {
  const { locale, t } = useI18n();
  const { data: profile, isLoading, isError, error } = useCurrentUser();
  const updateProfileMutation = useUpdateProfile();
  const [isEditing, setIsEditing] = useState(false);
  const profileSchema = useMemo(() => createProfileSchema(locale), [locale]);

  const canEditAvatarUrl = profile ? Object.prototype.hasOwnProperty.call(profile, 'avatarUrl') : false;
  const displayName = profile?.fullName || profile?.username || profile?.email || t('common.user');
  const projects = profile?.projectMemberships ?? [];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      avatarUrl: '',
    },
  });

  useEffect(() => {
    if (!profile) {
      return;
    }

    reset({
      fullName: profile.fullName ?? '',
      phone: profile.phone ?? '',
      avatarUrl: profile.avatarUrl ?? '',
    });
  }, [profile, reset]);

  const onSubmit = async (values: ProfileFormValues) => {
    try {
      await updateProfileMutation.mutateAsync({
        fullName: values.fullName.trim(),
        phone: values.phone.trim() || null,
        ...(canEditAvatarUrl ? { avatarUrl: values.avatarUrl.trim() || null } : {}),
      });
      setIsEditing(false);
      toast.success(t('profile.updateSuccess'));
    } catch (mutationError) {
      toast.error(getApiErrorMessage(mutationError, t('profile.updateFailed')));
    }
  };

  if (isLoading) {
    return (
      <section aria-busy="true" className="mx-auto max-w-7xl space-y-6">
        <div className="h-44 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </section>
    );
  }

  if (isError || !profile) {
    return (
      <ErrorState>{t('profile.loadFailed')} {getApiErrorMessage(error, '')}</ErrorState>
    );
  }

  const roles = profile.roles.map(normalizeRole);
  const dutyRoles = roles.filter((role) => DUTY_ROLES.includes(role));
  const isManager = dutyRoles.length > 0;
  const isAdminUser = roles.some((role) => ['ADMIN', 'ROOT'].includes(role));
  // STUDENT là vai trò nền của mọi tài khoản; chỉ hiện khi người dùng không giữ vai trò quản lý nào.
  const shownRoles = isManager ? dutyRoles : roles;
  const canRegisterFace = roles.includes('STUDENT') && !isManager;
  const ownProjectBase = roles.includes('PROJECT_APPROVER') ? '/app/my-projects' : '/app/research/projects';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="app-surface-elevated overflow-hidden rounded-2xl">
        <div aria-hidden="true" className="h-20 bg-gradient-to-r from-teal-600 via-emerald-500 to-sky-500" />
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:gap-5">
              <div className="-mt-10 shrink-0">
                {profile.avatarUrl ? (
                  <img alt={displayName} className="h-20 w-20 rounded-full border-4 border-white object-cover shadow-md dark:border-slate-900" src={profile.avatarUrl} />
                ) : (
                  <div aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-slate-900 text-3xl font-semibold text-white shadow-md dark:border-slate-900 dark:bg-slate-700">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 sm:mt-3">
                <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">{displayName}</h1>
                <p className="mt-0.5 break-all text-sm text-slate-600 dark:text-slate-300">{profile.email}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {isManager || isAdminUser
                    ? shownRoles.map((role) => <Badge key={role} variant="info">{formatRole(role, locale)}</Badge>)
                    : <Badge variant={profile.member ? 'success' : 'neutral'}>{t(profile.member ? 'role.member' : 'role.guest')}</Badge>}
                </div>
              </div>
            </div>
            {!isEditing ? (
              <Button className="w-full sm:mt-3 sm:w-auto" onClick={() => setIsEditing(true)} variant="outline">
                <Pencil aria-hidden="true" className="h-4 w-4" />{t('profile.edit')}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {!isEditing ? (
        <SectionCard title={t('profile.infoTitle')}>
          <dl className="grid gap-3 sm:grid-cols-2">
            <InfoTile icon={UserRound} label={t('profile.fullName')}>{profile.fullName || t('common.notUpdated')}</InfoTile>
            <InfoTile icon={Mail} label={t('common.email')}><span className="break-all">{profile.email}</span></InfoTile>
            <InfoTile icon={Phone} label={t('profile.phone')}>{profile.phone || t('common.notUpdated')}</InfoTile>
            <InfoTile icon={ShieldCheck} label={t('profile.roles')}>
              {isManager || isAdminUser ? shownRoles.map((role) => formatRole(role, locale)).join(', ') : t(profile.member ? 'role.member' : 'role.guest')}
            </InfoTile>
          </dl>
        </SectionCard>
      ) : (
        <SectionCard title={t('profile.editTitle')}>
          <form className="max-w-xl space-y-5" onSubmit={handleSubmit(onSubmit)}>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="fullName">{t('profile.fullName')}</label>
              <input id="fullName" className={INPUT_CLASS} disabled={updateProfileMutation.isPending} {...register('fullName')} />
              {errors.fullName ? <p className="mt-2 text-sm text-red-600" role="alert">{errors.fullName.message}</p> : null}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="phone">{t('profile.phone')}</label>
              <input id="phone" className={INPUT_CLASS} disabled={updateProfileMutation.isPending} placeholder="+84901234567" {...register('phone')} />
              {errors.phone ? <p className="mt-2 text-sm text-red-600" role="alert">{errors.phone.message}</p> : null}
            </div>

            {canEditAvatarUrl ? (
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="avatarUrl">{t('profile.avatarUrl')}</label>
                <input id="avatarUrl" className={INPUT_CLASS} disabled={updateProfileMutation.isPending} placeholder="https://example.com/avatar.jpg" {...register('avatarUrl')} />
                {errors.avatarUrl ? <p className="mt-2 text-sm text-red-600" role="alert">{errors.avatarUrl.message}</p> : null}
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
              <Button
                disabled={updateProfileMutation.isPending}
                variant="secondary"
                onClick={() => {
                  reset({
                    fullName: profile.fullName ?? '',
                    phone: profile.phone ?? '',
                    avatarUrl: profile.avatarUrl ?? '',
                  });
                  setIsEditing(false);
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button
                disabled={updateProfileMutation.isPending || !isDirty}
                loading={updateProfileMutation.isPending}
                loadingText={t('profile.saving')}
                type="submit"
              >
                {t('common.save')}
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      {projects.length > 0 || !isAdminUser ? (
        <SectionCard title={t('profile.projectsTitle')}>
          {projects.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {projects.map((project) => {
                const row = (
                  <>
                    <span aria-hidden="true" className="app-icon-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"><FolderKanban className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold text-slate-950 dark:text-slate-100">{project.projectTitle}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2">
                        <Badge variant="info">
                          {t(project.role === 'LEAD' ? 'role.projectLead' : project.role === 'SECRETARY' ? 'research.project.secretary' : 'role.member')}
                        </Badge>
                        {!project.approved ? <Badge variant="warning">{t('profile.projectPending')}</Badge> : null}
                      </span>
                    </span>
                  </>
                );
                return (
                  <li className="flex" key={`${project.projectId}-${project.role}`}>
                    {isAdminUser ? (
                      <div className="flex min-h-[5.5rem] w-full items-center gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">{row}</div>
                    ) : (
                      <Link className="app-action-card flex min-h-[5.5rem] w-full items-center gap-3 p-4" to={`${ownProjectBase}/${project.projectId}`}>{row}</Link>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('profile.noLabs')}</p>
          )}
        </SectionCard>
      ) : null}

      {canRegisterFace ? <FaceProfilePage embedded /> : null}
    </div>
  );
}
