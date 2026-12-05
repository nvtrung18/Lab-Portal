import { UserMinus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { Badge, Button, EmptyState, ErrorState, LoadingState, Modal } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import { useProjectMembers, useRemoveProjectMember, type ProjectMember } from '../members';
import type { ResearchProject } from '../types';

interface ProjectMembersPanelProps {
  /** Projects the user runs, one of which is shown at a time. */
  projects: ResearchProject[];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** Members of the projects the user runs; a member can leave only with a successor taking over their work. */
export function ProjectMembersPanel({ projects }: ProjectMembersPanelProps) {
  const { t } = useI18n();
  const selectId = useId();
  const [projectId, setProjectId] = useState<number | null>(projects[0]?.id ?? null);
  const [leaving, setLeaving] = useState<ProjectMember | null>(null);
  const [successorId, setSuccessorId] = useState('');

  useEffect(() => {
    if (!projects.some((project) => project.id === projectId)) setProjectId(projects[0]?.id ?? null);
  }, [projects, projectId]);

  const { data: members = [], isLoading, isError, refetch } = useProjectMembers(projectId);
  const removeMember = useRemoveProjectMember(projectId ?? 0);
  const successors = members.filter((member) => member.userId !== leaving?.userId);

  if (projects.length === 0) {
    return <EmptyState>{t('projectMembers.noProjects')}</EmptyState>;
  }

  const closeDialog = () => {
    setLeaving(null);
    setSuccessorId('');
  };

  return (
    <section className="space-y-4">
      <div className="app-surface-elevated flex flex-wrap items-end justify-between gap-3 rounded-2xl p-4">
        <label className="block min-w-0 flex-1 text-sm font-semibold text-slate-700 dark:text-slate-200 sm:max-w-md" htmlFor={selectId}>
          {t('projectMembers.project')}
          <select
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            id={selectId}
            onChange={(event) => setProjectId(Number(event.target.value))}
            value={projectId ?? ''}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ''}{project.title}</option>
            ))}
          </select>
        </label>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('projectMembers.count', undefined, { count: members.length })}
        </p>
      </div>

      {isLoading ? <LoadingState /> : null}
      {isError ? <ErrorState onRetry={() => void refetch()}>{t('projectMembers.loadFailed')}</ErrorState> : null}
      {!isLoading && !isError && members.length === 0 ? <EmptyState>{t('projectMembers.empty')}</EmptyState> : null}

      {members.length > 0 ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {members.map((member) => {
            const name = member.fullName || member.email;
            return (
              <li className="app-surface-elevated flex min-w-0 items-center gap-3 rounded-2xl p-4" key={member.userId}>
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {initials(name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-950 dark:text-white">
                    <span className="min-w-0 break-words">{name}</span>
                    {member.secretary ? <Badge variant="info">{t('projectMembers.secretary')}</Badge> : null}
                  </p>
                  <p className="break-all text-sm text-slate-500 dark:text-slate-400">{member.email}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {member.source === 'APPLICATION' ? t('projectMembers.sourceApplication') : t('projectMembers.sourceAdmin')}
                  </p>
                </div>
                <Button
                  aria-label={`${t('projectMembers.remove')}: ${name}`}
                  disabled={members.length < 2}
                  onClick={() => setLeaving(member)}
                  size="sm"
                  title={members.length < 2 ? t('projectMembers.needSuccessor') : undefined}
                  type="button"
                  variant="dangerOutline"
                >
                  <UserMinus aria-hidden="true" className="h-4 w-4" />
                  <span className="hidden sm:inline">{t('projectMembers.remove')}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <Modal
        closeDisabled={removeMember.isPending}
        footer={(
          <>
            <Button disabled={removeMember.isPending} onClick={closeDialog} type="button" variant="secondary">{t('common.cancel')}</Button>
            <Button
              disabled={!successorId}
              loading={removeMember.isPending}
              onClick={() => {
                if (leaving && successorId) {
                  removeMember.mutate({ userId: leaving.userId, successorUserId: Number(successorId) }, { onSuccess: closeDialog });
                }
              }}
              type="button"
              variant="danger"
            >
              {t('projectMembers.remove')}
            </Button>
          </>
        )}
        isOpen={leaving !== null}
        onClose={closeDialog}
        size="sm"
        subtitle={leaving ? leaving.fullName || leaving.email : undefined}
        title={t('projectMembers.removeTitle')}
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('projectMembers.removeHint')}</p>
        <label className="mt-4 block text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t('projectMembers.successor')}
          <select
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            onChange={(event) => setSuccessorId(event.target.value)}
            value={successorId}
          >
            <option value="">{t('projectMembers.successorPlaceholder')}</option>
            {successors.map((member) => (
              <option key={member.userId} value={member.userId}>{member.fullName || member.email}</option>
            ))}
          </select>
        </label>
      </Modal>
    </section>
  );
}
