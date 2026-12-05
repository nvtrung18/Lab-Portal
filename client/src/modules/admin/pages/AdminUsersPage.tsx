import { useMemo, useState } from 'react';
import { Lock, LockOpen, Search, UserCog, UsersRound, X } from 'lucide-react';

import { getStoredUser } from '../../../shared/api';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  type BadgeVariant,
} from '../../../shared/components';
import {
  ADMIN,
  FACILITY_MANAGER,
  LAB_HEAD,
  PROJECT_APPROVER,
  PROJECT_LEAD,
  ROOT,
} from '../../../shared/constants/roles';
import { getPermissions, normalizeRoles, roleLabelKey } from '../../../shared/auth/permissions';
import { useI18n, type Locale } from '../../../shared/i18n';
import type { AdminUser } from '../api';
import { SuccessorPickerDialog, UserAvatar } from '../components';
import {
  useAddFacilityManager,
  useAdminUsers,
  useAssignProjectApprover,
  useBanUser,
  useGrantProjectLead,
  useRemoveFacilityManager,
  useAdminProjects,
  useRevokeProjectLead,
  useUnbanUser,
} from '../hooks';

/** Nút trong hộp thoại Quản lý vai trò: cùng chiều rộng; cấp/gán là nút chính, gỡ là nút viền đỏ. */
const ROLE_ACTION = 'w-24 shrink-0';
// `!` vì `.app-button-outline` có độ ưu tiên cao hơn các lớp màu thông thường.
const SUCCESS_OUTLINE = '!border-emerald-300 !text-emerald-700 hover:!bg-emerald-50 dark:!border-emerald-500/50 dark:!text-emerald-400 dark:hover:!bg-emerald-950/30';

const roleOptions = ['', PROJECT_APPROVER, PROJECT_LEAD, FACILITY_MANAGER];
const statusOptions = ['', 'ACTIVE', 'BANNED', 'DISABLED'];

type Translate = (key: string, fallback?: string) => string;

function formatDate(value: string | undefined, locale: Locale, t: Translate) {
  return value
    ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN').format(new Date(value))
    : t('common.notUpdated');
}

function isBanned(status: string) {
  return ['BANNED', 'DISABLED', 'SUSPENDED', 'INACTIVE'].includes(status.toUpperCase());
}

function formatStatus(status: string, t: Translate) {
  const upper = status.toUpperCase();
  if (upper === 'ACTIVE') return t('adminUsers.active');
  if (upper === 'DISABLED') return t('adminUsers.disabled');
  if (isBanned(status)) return t('adminUsers.banned');
  return status;
}

function statusBadgeVariant(status: string): BadgeVariant {
  const upper = status.toUpperCase();
  if (upper === 'ACTIVE') return 'success';
  if (upper === 'DISABLED') return 'warning';
  if (isBanned(status)) return 'danger';
  return 'neutral';
}

function hasRole(user: AdminUser, role: string) {
  return normalizeRoles(user.roles).includes(role as never);
}

type ConfirmAction =
  | { type: 'ban'; userId: number; userName: string }
  | { type: 'unban'; userId: number; userName: string };

export function AdminUsersPage() {
  const { locale, t } = useI18n();
  const { data: users = [], isLoading, isError, refetch } = useAdminUsers();
  const banMutation = useBanUser();
  const unbanMutation = useUnbanUser();
  const grantLead = useGrantProjectLead();
  const revokeLead = useRevokeProjectLead();
  const { data: adminProjects = [] } = useAdminProjects();
  const addFacility = useAddFacilityManager();
  const removeFacility = useRemoveFacilityManager();
  const assignApprover = useAssignProjectApprover();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [roleUserId, setRoleUserId] = useState<number | null>(null);
  const [revokingLead, setRevokingLead] = useState<AdminUser | null>(null);

  const currentUser = getStoredUser();
  const permissions = getPermissions(currentUser);

  // Admins and Root are managed by Root; this page manages the people below them.
  const managedUsers = useMemo(
    () =>
      users.filter(
        (user) =>
          !hasRole(user, ADMIN) && !hasRole(user, ROOT) && user.status.toUpperCase() !== 'PENDING_VERIFICATION',
      ),
    [users],
  );

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return managedUsers.filter((user) => {
      const matchesSearch =
        !keyword ||
        user.fullName?.toLowerCase().includes(keyword) ||
        user.email.toLowerCase().includes(keyword);
      const matchesRole = !roleFilter || hasRole(user, roleFilter);
      const matchesStatus =
        !statusFilter ||
        user.status.toUpperCase() === statusFilter ||
        (statusFilter === 'BANNED' && isBanned(user.status));
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [managedUsers, roleFilter, search, statusFilter]);

  const roleUser = users.find((user) => user.id === roleUserId) ?? null;
  // A successor is only needed while the leaver leads an approved or submitted project; drafts go with them.
  const leadsLiveProject = adminProjects.some((project) => project.managerId === revokingLead?.id
    && (project.approvalStatus === 'APPROVED' || project.approvalStatus === 'PENDING'));
  const successorCandidates = managedUsers.filter(
    (user) => user.id !== revokingLead?.id && user.status.toUpperCase() === 'ACTIVE',
  );

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    try {
      if (confirmAction.type === 'ban') {
        await banMutation.mutateAsync(confirmAction.userId);
      } else {
        await unbanMutation.mutateAsync(confirmAction.userId);
      }
    } finally {
      setConfirmAction(null);
    }
  };

  const isMutating =
    banMutation.isPending ||
    unbanMutation.isPending ||
    grantLead.isPending ||
    revokeLead.isPending ||
    addFacility.isPending ||
    removeFacility.isPending ||
    assignApprover.isPending;

  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <LoadingState className="text-slate-600 dark:text-slate-300" />
      </section>
    );
  }

  if (isError) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <ErrorState onRetry={() => refetch()} />
      </section>
    );
  }

  const fill = (key: string, params: Record<string, string>) =>
    t(key).replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? `{${name}}`);
  const hasActiveFilters = Boolean(search || roleFilter || statusFilter);

  const displayName = (user: AdminUser) => user.fullName || user.username || t('common.notUpdated');
  const dutyRolesOf = (user: AdminUser) =>
    normalizeRoles(user.roles).filter((role) =>
      [PROJECT_APPROVER, PROJECT_LEAD, FACILITY_MANAGER].includes(role as typeof PROJECT_LEAD),
    );
  const renderIdentity = (user: AdminUser) => (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar name={displayName(user)} />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-slate-900 dark:text-slate-100">{displayName(user)}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</span>
      </span>
    </div>
  );
  const renderRoleBadges = (user: AdminUser) => {
    const roles = dutyRolesOf(user);
    return roles.length === 0 ? (
      <span className="text-slate-400">—</span>
    ) : (
      <div className="flex flex-wrap gap-1">
        {roles.map((role) => (
          <Badge key={role} variant="info">{t(roleLabelKey(role))}</Badge>
        ))}
      </div>
    );
  };
  /** `compact`: trong bảng, dưới xl nút chỉ còn biểu tượng để cột Thao tác không bị cắt. */
  const renderActions = (user: AdminUser, compact = false) => {
    const isSelf = currentUser?.id === user.id;
    const name = displayName(user);
    return (
      <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
        <Button size="sm" variant="outline" disabled={isMutating} onClick={() => setRoleUserId(user.id)}
          className={compact ? 'h-10 w-10 shrink-0 p-0 xl:w-auto xl:px-3' : undefined}
          aria-label={`${t('adminUsers.manageRoles')}: ${name}`} title={t('adminUsers.manageRoles')}>
          {compact ? (
            <>
              <UserCog className="h-4 w-4 xl:hidden" />
              <span className="hidden xl:inline">{t('adminUsers.manageRoles')}</span>
            </>
          ) : (
            t('adminUsers.manageRoles')
          )}
        </Button>
        {isBanned(user.status) ? (
          <Button size="sm" variant="outline" className={`h-10 w-10 shrink-0 p-0 ${SUCCESS_OUTLINE}`}
            aria-label={`${t('adminUsers.unlock')}: ${name}`} title={t('adminUsers.unlock')} disabled={isMutating}
            onClick={() => setConfirmAction({ type: 'unban', userId: user.id, userName: name })}>
            <LockOpen className="h-4 w-4" />
          </Button>
        ) : (
          <Button size="sm" variant="dangerOutline" className="h-10 w-10 shrink-0 p-0"
            aria-label={`${t('adminUsers.lock')}: ${name}`}
            title={isSelf ? t('adminUsers.selfLockDenied') : t('adminUsers.lock')} disabled={isMutating || isSelf}
            onClick={() => setConfirmAction({ type: 'ban', userId: user.id, userName: name })}>
            <Lock className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        actions={(
          <span className="inline-flex shrink-0 items-center rounded-full bg-teal-50 px-3 py-1 text-sm font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-500/30">
            {filteredUsers.length} {t('adminUsers.countSuffix')}
          </span>
        )}
        icon={UsersRound}
        title={t('adminUsers.title')}
      />

      <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              aria-label={t('adminUsers.searchPlaceholder')}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-100"
              placeholder={t('adminUsers.searchPlaceholder')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:items-center">
            <select
              aria-label={t('adminUsers.tableRole')}
              className="h-10 min-w-[170px] rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm font-medium text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-200"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
            >
              {roleOptions.map((role) => (
                <option key={role || 'all'} value={role}>
                  {role ? t(roleLabelKey(role)) : t('adminUsers.allRoles')}
                </option>
              ))}
            </select>
            <select
              aria-label={t('adminUsers.tableStatus')}
              className="h-10 min-w-[150px] rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-sm font-medium text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-200"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              {statusOptions.map((status) => (
                <option key={status || 'all'} value={status}>
                  {status ? formatStatus(status, t) : t('adminUsers.allStatuses')}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <Button
                size="sm"
                variant="ghost"
                className="h-10"
                onClick={() => {
                  setSearch('');
                  setRoleFilter('');
                  setStatusFilter('');
                }}
              >
                {t('common.reset')}
              </Button>
            )}
          </div>
        </div>
      </div>

      {filteredUsers.length === 0 ? (
        <EmptyState className="rounded-xl border border-dashed border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900/60" />
      ) : (
        <div
          aria-label={t('adminUsers.title')}
          className="app-table-frame hidden min-w-0 max-w-full overflow-x-auto rounded-xl md:block border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60"
          role="region"
          tabIndex={0}
        >
          <table className="w-full min-w-[620px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200/90 bg-slate-50/80 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3.5">{t('adminUsers.tableName')}</th>
                <th className="px-4 py-3.5">{t('adminUsers.tableRole')}</th>
                <th className="px-4 py-3.5">{t('adminUsers.tableStatus')}</th>
                <th className="hidden px-4 py-3.5 xl:table-cell">{t('adminUsers.tableCreated')}</th>
                <th className="px-4 py-3.5 text-right">{t('adminUsers.tableActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="max-w-[280px] px-4 py-3.5">{renderIdentity(user)}</td>
                  <td className="px-4 py-3.5">{renderRoleBadges(user)}</td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <Badge variant={statusBadgeVariant(user.status)}>{formatStatus(user.status, t)}</Badge>
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400 xl:table-cell">
                    {formatDate(user.createdAt, locale, t)}
                  </td>
                  <td className="px-4 py-3.5 text-right">{renderActions(user, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filteredUsers.length > 0 ? (
        <ul aria-label={t('adminUsers.title')} className="space-y-3 md:hidden">
          {filteredUsers.map((user) => (
            <li key={user.id} className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
              {renderIdentity(user)}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeVariant(user.status)}>{formatStatus(user.status, t)}</Badge>
                {renderRoleBadges(user)}
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(user.createdAt, locale, t)}</span>
                {renderActions(user)}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {confirmAction ? (
        <Modal
          title={confirmAction.type === 'ban' ? t('adminUsers.confirmLockTitle') : t('adminUsers.confirmUnlockTitle')}
          size="sm"
          closeDisabled={isMutating}
          onClose={() => setConfirmAction(null)}
        >
          <p className="mt-3 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">
            {fill(
              confirmAction.type === 'ban' ? 'adminUsers.confirmLockMessage' : 'adminUsers.confirmUnlockMessage',
              { user: confirmAction.userName },
            )}
          </p>
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button size="sm" variant="outline" disabled={isMutating} onClick={() => setConfirmAction(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" variant={confirmAction.type === 'ban' ? 'danger' : 'primary'}
              loading={isMutating} onClick={() => void executeConfirmedAction()}>
              {t('common.confirm')}
            </Button>
          </div>
        </Modal>
      ) : null}

      {roleUser ? (
        <Modal title={t('adminUsers.manageRoles')} subtitle={roleUser.fullName || roleUser.email} size="md"
          onClose={() => setRoleUserId(null)}>
          <ul className="mt-2 space-y-3">
            <li className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t('role.projectLead')}</span>
              {hasRole(roleUser, PROJECT_LEAD) ? (
                <Button size="sm" variant="dangerOutline" className={ROLE_ACTION} disabled={isMutating}
                  onClick={() => { setRevokingLead(roleUser); setRoleUserId(null); }}>
                  {t('governance.remove')}
                </Button>
              ) : (
                <Button size="sm" className={ROLE_ACTION} disabled={isMutating} onClick={() => grantLead.mutate(roleUser.id)}>
                  {t('governance.grant')}
                </Button>
              )}
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t('role.facilityManager')}</span>
              {hasRole(roleUser, FACILITY_MANAGER) ? (
                <Button size="sm" variant="dangerOutline" className={ROLE_ACTION} disabled={isMutating}
                  onClick={() => removeFacility.mutate(roleUser.id)}>
                  {t('governance.remove')}
                </Button>
              ) : (
                <Button size="sm" className={ROLE_ACTION} disabled={isMutating} onClick={() => addFacility.mutate(roleUser.id)}>
                  {t('governance.grant')}
                </Button>
              )}
            </li>
            {permissions.isLabHead ? (
              <li className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{t('role.projectApprover')}</span>
                {hasRole(roleUser, PROJECT_APPROVER) ? (
                  <Badge variant="info">{t('governance.currentHolder')}</Badge>
                ) : (
                  <Button size="sm" className={ROLE_ACTION} disabled={isMutating}
                    onClick={() => assignApprover.mutate(roleUser.id)}>
                    {t('governance.assign')}
                  </Button>
                )}
              </li>
            ) : null}
          </ul>
          {!permissions.isLabHead && !hasRole(roleUser, LAB_HEAD) ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">{t('governance.approverHint')}</p>
          ) : null}
        </Modal>
      ) : null}

      <SuccessorPickerDialog
        open={Boolean(revokingLead)}
        title={t('governance.revokeLeadTitle')}
        description={revokingLead ? revokingLead.fullName || revokingLead.email : undefined}
        candidates={successorCandidates}
        optional={!leadsLiveProject}
        pending={revokeLead.isPending}
        onCancel={() => setRevokingLead(null)}
        onConfirm={(successorUserId) => {
          if (!revokingLead || (leadsLiveProject && successorUserId == null)) return;
          revokeLead.mutate(
            { userId: revokingLead.id, successorUserId },
            { onSuccess: () => setRevokingLead(null) },
          );
        }}
      />
    </div>
  );
}
