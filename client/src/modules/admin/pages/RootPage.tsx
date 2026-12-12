import { LogOut, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';

import { clearAuthTokens } from '../../../shared/api';
import { Button, ConfirmDialog, ErrorState, LanguageSwitcher, LoadingState, ThemeToggle } from '../../../shared/components';
import { LAB_HEAD, ADMIN, FACILITY_MANAGER, PROJECT_APPROVER, PROJECT_LEAD } from '../../../shared/constants/roles';
import { normalizeRoles, roleLabelKey } from '../../../shared/auth/permissions';
import { useI18n } from '../../../shared/i18n';
import type { AdminUser } from '../api';
import { SuccessorPickerDialog } from '../components';
import {
  useAssignLabHead,
  useGrantAdmin,
  useRevokeAdmin,
  useRootAssignProjectApprover,
  useRootRemoveFacilityManager,
  useRootRevokeProjectLead,
  useRootUsers,
  useRootVacateLabHead,
  useRootVacateProjectApprover,
} from '../hooks';

/** The roles Root can take away; the base STUDENT role is never removed. */
const REMOVABLE_ROLES: string[] = [ADMIN, LAB_HEAD, PROJECT_APPROVER, PROJECT_LEAD, FACILITY_MANAGER];

interface RoleRemoval {
  user: AdminUser;
  role: string;
}

function hasRole(user: AdminUser, role: string) {
  return normalizeRoles(user.roles).includes(role as never);
}

/**
 * Root only builds the hierarchy: it names the admins and the Lab Head. It does not work inside projects.
 */
export function RootPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: users = [], isLoading, isError, refetch } = useRootUsers();
  const grantAdmin = useGrantAdmin();
  const revokeAdmin = useRevokeAdmin();
  const assignLabHead = useAssignLabHead();
  const assignApprover = useRootAssignProjectApprover();
  const revokeLead = useRootRevokeProjectLead();
  const removeFacility = useRootRemoveFacilityManager();
  const vacateLabHead = useRootVacateLabHead();
  const vacateApprover = useRootVacateProjectApprover();
  const [search, setSearch] = useState('');
  const [revoking, setRevoking] = useState<AdminUser | null>(null);
  const [removal, setRemoval] = useState<RoleRemoval | null>(null);

  const visibleUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((user) =>
      [user.fullName, user.email, user.username].some((value) => value?.toLowerCase().includes(term)),
    );
  }, [search, users]);

  const labHead = users.find((user) => hasRole(user, LAB_HEAD));
  const revokingIsLabHead = Boolean(revoking && hasRole(revoking, LAB_HEAD));
  const successorCandidates = users.filter(
    (user) => user.id !== revoking?.id && user.status.toUpperCase() === 'ACTIVE',
  );

  const startRemoval = (user: AdminUser, role: string) => {
    if (role === ADMIN) setRevoking(user);
    else setRemoval({ user, role });
  };
  // Root may always leave the successor empty: the position stays vacant (Lab Head, Senior Manager) or the projects
  // wait without a lead until an admin assigns one (Project Manager). A Facility Manager just leaves.
  const removalCandidates = successorCandidates.filter((user) => {
    if (removal?.role === LAB_HEAD) return hasRole(user, ADMIN) && user.id !== removal.user.id;
    return user.id !== removal?.user.id;
  });
  const removalPending = assignLabHead.isPending || assignApprover.isPending || revokeLead.isPending
    || vacateLabHead.isPending || vacateApprover.isPending;
  const closeRemoval = () => setRemoval(null);
  const confirmRemoval = (successorUserId: number | null) => {
    if (!removal) return;
    const options = { onSuccess: closeRemoval };
    if (removal.role === LAB_HEAD) {
      if (successorUserId != null) assignLabHead.mutate(successorUserId, options);
      else vacateLabHead.mutate(removal.user.id, options);
    } else if (removal.role === PROJECT_APPROVER) {
      if (successorUserId != null) assignApprover.mutate(successorUserId, options);
      else vacateApprover.mutate(removal.user.id, options);
    } else if (removal.role === PROJECT_LEAD) revokeLead.mutate({ userId: removal.user.id, successorUserId }, options);
  };
  const removalUserName = removal ? removal.user.fullName || removal.user.email : '';

  const handleLogout = () => {
    clearAuthTokens();
    queryClient.clear();
    navigate('/vi', { replace: true });
  };

  return (
    <div className="app-shell min-h-dvh px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:px-8">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div>
          <p className="app-workspace-eyebrow">{t('common.appTitle')}</p>
          <h1 className="text-xl font-semibold">{t('root.title')}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          <Button variant="outline" onClick={handleLogout} aria-label={t('common.logout')}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">{t('common.logout')}</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-6xl space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('root.description')}</p>
        <p className="text-sm">
          <span className="font-medium">{t('role.labHead')}: </span>
          {labHead ? labHead.fullName || labHead.email : t('root.noLabHead')}
        </p>

        <input
          className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 sm:max-w-sm"
          placeholder={t('root.searchPlaceholder')}
          aria-label={t('root.searchPlaceholder')}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        {isLoading ? <LoadingState>{t('common.loading')}</LoadingState> : null}
        {isError ? <ErrorState onRetry={() => void refetch()}>{t('root.loadFailed')}</ErrorState> : null}

        {!isLoading && !isError ? (
          <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">{t('root.user')}</th>
                  <th className="px-4 py-3">{t('root.roles')}</th>
                  <th className="px-4 py-3 text-right">{t('root.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((user) => {
                  const isAdmin = hasRole(user, ADMIN);
                  const isLabHead = hasRole(user, LAB_HEAD);
                  return (
                    <tr key={user.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-3">
                        <p className="font-medium">{user.fullName || user.username || user.email}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {normalizeRoles(user.roles).map((role) => {
                            const removable = REMOVABLE_ROLES.includes(role);
                            const label = t(roleLabelKey(role));
                            return (
                              <span key={role} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 text-xs font-semibold ${removable ? 'pr-0.5' : 'pr-2.5'} ${role === ADMIN || role === LAB_HEAD ? 'bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                                {label}
                                {removable ? (
                                  <button
                                    type="button"
                                    aria-label={t('root.removeRoleAria', undefined, { role: label, name: user.fullName || user.email })}
                                    className="!min-h-0 inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-rose-100 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                    onClick={() => startRemoval(user, role)}
                                  >
                                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          {!isAdmin ? (
                            <Button size="sm" loading={grantAdmin.isPending}
                              onClick={() => grantAdmin.mutate(user.id)}>
                              {t('root.grantAdmin')}
                            </Button>
                          ) : (
                            <>
                              {!isLabHead ? (
                                <Button size="sm" variant="outline" loading={assignLabHead.isPending}
                                  onClick={() => assignLabHead.mutate(user.id)}>
                                  {t('root.assignLabHead')}
                                </Button>
                              ) : null}
                              <Button size="sm" variant="danger" onClick={() => setRevoking(user)}>
                                {t('root.revokeAdmin')}
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </main>

      <SuccessorPickerDialog
        open={Boolean(removal) && removal?.role !== FACILITY_MANAGER}
        title={t('root.removeRoleTitle', undefined, { role: removal ? t(roleLabelKey(removal.role)) : '' })}
        description={removalUserName}
        candidates={removalCandidates}
        optional
        emptyHint={removal ? t(removal.role === PROJECT_LEAD ? 'root.emptyLeadHint' : 'root.emptyRoleHint') : undefined}
        pending={removalPending}
        onCancel={closeRemoval}
        onConfirm={confirmRemoval}
      />

      <ConfirmDialog
        confirmLabel={t('governance.confirmRemove')}
        isOpen={removal?.role === FACILITY_MANAGER}
        isPending={removeFacility.isPending}
        message={t('root.removeFacilityMessage', undefined, { name: removalUserName })}
        onCancel={closeRemoval}
        onConfirm={() => removal && removeFacility.mutate(removal.user.id, { onSuccess: closeRemoval })}
        title={t('root.removeRoleTitle', undefined, { role: t(roleLabelKey(FACILITY_MANAGER)) })}
      />

      <SuccessorPickerDialog
        open={Boolean(revoking)}
        title={t('root.revokeTitle')}
        description={revoking ? revoking.fullName || revoking.email : undefined}
        candidates={successorCandidates}
        extraLabel={revokingIsLabHead ? t('root.newLabHead') : undefined}
        extraCandidates={successorCandidates}
        optional
        extraOptional
        emptyHint={t('root.emptyAdminHint')}
        pending={revokeAdmin.isPending}
        onCancel={() => setRevoking(null)}
        onConfirm={(successorUserId, newLabHeadUserId) => {
          if (!revoking) return;
          revokeAdmin.mutate(
            { userId: revoking.id, successorUserId, newLabHeadUserId },
            { onSuccess: () => setRevoking(null) },
          );
        }}
      />
    </div>
  );
}
