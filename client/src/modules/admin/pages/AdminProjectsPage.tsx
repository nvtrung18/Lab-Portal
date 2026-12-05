import { FolderKanban } from 'lucide-react';
import { useState } from 'react';

import { Badge, Button, EmptyState, ErrorState, LoadingState, PageHeader, type BadgeVariant } from '../../../shared/components';
import { ADMIN, ROOT } from '../../../shared/constants/roles';
import { normalizeRoles } from '../../../shared/auth/permissions';
import { useI18n } from '../../../shared/i18n';
import type { AdminProject, AdminUser } from '../api';
import { SuccessorPickerDialog, UserAvatar } from '../components';
import {
  useAdminProjects,
  useAdminUsers,
  useAssignProjectMember,
  useProjectMembers,
  useRemoveProjectMember,
  useReplaceProjectLead,
  useSetProjectSecretary,
} from '../hooks';

const APPROVAL_VARIANT: Record<string, BadgeVariant> = {
  DRAFT: 'neutral',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

function userLabel(user: AdminUser) {
  return `${user.fullName || user.username || user.email} (${user.email})`;
}

/** Admin works with people around a project (lead, secretary, members) but not inside it. */
export function AdminProjectsPage() {
  const { t } = useI18n();
  const { data: projects = [], isLoading, isError, refetch } = useAdminProjects();
  const { data: users = [] } = useAdminUsers();
  const [selected, setSelected] = useState<AdminProject | null>(null);
  const [newMemberId, setNewMemberId] = useState('');
  const [newLeadId, setNewLeadId] = useState('');
  const [removingUserId, setRemovingUserId] = useState<number | null>(null);
  // Mặc định chọn dự án đầu tiên để bảng chi tiết luôn có nội dung, không để trống nửa màn hình.
  const current = projects.find((project) => project.id === selected?.id) ?? projects[0] ?? null;
  const { data: members = [] } = useProjectMembers(current?.id ?? null);
  const replaceLead = useReplaceProjectLead();
  const setSecretary = useSetProjectSecretary();
  const assignMember = useAssignProjectMember();
  const removeMember = useRemoveProjectMember();

  const candidates = users.filter((user) => {
    const roles = normalizeRoles(user.roles);
    return user.status.toUpperCase() === 'ACTIVE' && !roles.includes(ADMIN) && !roles.includes(ROOT);
  });
  const memberIds = new Set(members.map((member) => member.userId));
  const removing = members.find((member) => member.userId === removingUserId) ?? null;
  const successors = members.filter((member) => member.userId !== removingUserId);
  const busy = replaceLead.isPending || setSecretary.isPending || assignMember.isPending || removeMember.isPending;

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader icon={FolderKanban} title={t('adminProjects.title')} />

      {projects.length === 0 ? <EmptyState /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ul className="space-y-2">
            {projects.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  className={`w-full rounded-xl border p-4 text-left shadow-sm transition ${
                    current?.id === project.id
                      ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                  onClick={() => { setSelected(project); setNewMemberId(''); setNewLeadId(''); }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-semibold text-slate-900 dark:text-white">{project.title}</span>
                    {project.approvalStatus ? (
                      <Badge variant={APPROVAL_VARIANT[project.approvalStatus] ?? 'neutral'}>
                        {t(`research.project.approval.${project.approvalStatus}`)}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {t('projectCatalog.lead')}: {project.managerName ?? t('common.notUpdated')}
                  </p>
                </button>
              </li>
            ))}
          </ul>

          {current ? (
            <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-semibold text-slate-900 dark:text-white">{current.title}</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {t('projectCatalog.lead')}: <span className="font-medium text-slate-700 dark:text-slate-200">{current.managerName ?? t('common.notUpdated')}</span>
                  </p>
                </div>
                {current.approvalStatus ? (
                  <Badge variant={APPROVAL_VARIANT[current.approvalStatus] ?? 'neutral'}>
                    {t(`research.project.approval.${current.approvalStatus}`)}
                  </Badge>
                ) : null}
              </div>

              <div>
                <label className="block text-sm font-medium" htmlFor="project-lead">{t('adminProjects.replaceLead')}</label>
                <div className="mt-2 flex gap-2">
                  <select id="project-lead" value={newLeadId} onChange={(e) => setNewLeadId(e.target.value)}
                    className="min-h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option value="">{t('governance.pickUser')}</option>
                    {candidates.filter((user) => user.id !== current.managerId).map((user) => (
                      <option key={user.id} value={user.id}>{userLabel(user)}</option>
                    ))}
                  </select>
                  <Button className="w-24" disabled={!newLeadId || busy}
                    onClick={() => replaceLead.mutate({ projectId: current.id, newLeadUserId: Number(newLeadId) })}>
                    {t('governance.assign')}
                  </Button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                <label className="block text-sm font-medium" htmlFor="project-secretary">{t('research.project.secretary')}</label>
                <div className="mt-2 flex gap-2">
                  <select id="project-secretary" value={current.secretaryId ?? ''}
                    onChange={(e) => setSecretary.mutate({
                      projectId: current.id,
                      secretaryUserId: e.target.value ? Number(e.target.value) : null,
                    })}
                    disabled={busy}
                    className="min-h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option value="">{t('adminProjects.noSecretary')}</option>
                    {members.filter((member) => member.userId !== current.managerId).map((member) => (
                      <option key={member.userId} value={member.userId}>{member.fullName || member.email}</option>
                    ))}
                  </select>
                </div>
                <p className="mt-1 text-xs text-slate-500">{t('adminProjects.secretaryHint')}</p>
              </div>

              <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  {t('adminProjects.members')}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{members.length}</span>
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {members.length === 0 ? (
                    <li className="py-2 text-sm text-slate-500">{t('common.notUpdated')}</li>
                  ) : members.map((member) => (
                    <li key={member.userId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="flex min-w-0 items-center gap-3">
                        <UserAvatar name={member.fullName || member.email} />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">{member.fullName || member.email}</span>
                            {member.secretary ? <Badge variant="info">{t('research.project.secretary')}</Badge> : null}
                          </span>
                          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{member.email}</span>
                        </span>
                      </span>
                      {member.userId !== current.managerId ? (
                        <Button size="sm" variant="dangerOutline" className="w-20" disabled={busy}
                          onClick={() => setRemovingUserId(member.userId)}>
                          {t('governance.remove')}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  <select value={newMemberId} onChange={(e) => setNewMemberId(e.target.value)}
                    aria-label={t('adminProjects.addMember')}
                    className="min-h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option value="">{t('adminProjects.addMember')}</option>
                    {candidates.filter((user) => !memberIds.has(user.id) && user.id !== current.managerId).map((user) => (
                      <option key={user.id} value={user.id}>{userLabel(user)}</option>
                    ))}
                  </select>
                  <Button className="w-24" disabled={!newMemberId || busy || current.approvalStatus !== 'APPROVED'}
                    onClick={() => assignMember.mutate(
                      { projectId: current.id, userId: Number(newMemberId) },
                      { onSuccess: () => setNewMemberId('') },
                    )}>
                    {t('governance.assign')}
                  </Button>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}

      <SuccessorPickerDialog
        open={removing != null}
        title={t('adminProjects.removeMemberTitle')}
        description={removing ? removing.fullName || removing.email : undefined}
        candidates={successors.map((member) => ({
          id: member.userId,
          email: member.email,
          fullName: member.fullName,
          status: 'ACTIVE',
          roles: [],
        }))}
        pending={removeMember.isPending}
        onCancel={() => setRemovingUserId(null)}
        onConfirm={(successorUserId) => {
          if (!current || removing == null || successorUserId == null) return;
          removeMember.mutate(
            { projectId: current.id, userId: removing.userId, successorUserId },
            { onSuccess: () => setRemovingUserId(null) },
          );
        }}
      />
    </div>
  );
}
