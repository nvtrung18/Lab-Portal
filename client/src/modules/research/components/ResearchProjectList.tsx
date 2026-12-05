import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Button, ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import {
  useApproveResearchProject,
  useCreateResearchProject,
  useDeleteResearchProject,
  useRejectResearchProject,
  useResearchProjectsByLab,
  useStudentResearchProjectsByLab,
  useSubmitResearchProject,
  useUpdateResearchProject,
} from '../hooks';
import { projectDetailPath, useProjectsBasePath } from '../routes';
import type { ResearchProject } from '../types';
import { CreateResearchProjectModal } from './CreateResearchProjectModal';
import { ProjectCard } from './ProjectCard';
import { ProjectPreviewDialog } from './ProjectPreviewDialog';
import { RejectProjectDialog } from './RejectProjectDialog';

interface ResearchProjectListProps {
  labId: number | null;
  canCreate: boolean;
  mode?: 'manager' | 'student';
  currentUserId?: number | null;
  /** Senior Manager: decides submitted projects. */
  canApprove?: boolean;
  /** Which projects to list: all of them, only those waiting for approval, or only the ones the user runs. */
  scope?: 'all' | 'pending' | 'mine';
}

// A link styled exactly like <Button size="sm" variant="outline"> so the two sit side by side as one family.
const LINK_BUTTON_CLASS = 'app-button app-button-outline inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--lab-brand-radius)] border px-3 py-1 text-center text-xs font-semibold leading-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2';

export function ResearchProjectList({
  labId,
  canCreate,
  mode = 'manager',
  currentUserId,
  canApprove = false,
  scope = 'all',
}: ResearchProjectListProps) {
  const { t } = useI18n();
  const basePath = useProjectsBasePath();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ResearchProject | null>(null);
  const [rejectingProject, setRejectingProject] = useState<ResearchProject | null>(null);
  const [approvingProject, setApprovingProject] = useState<ResearchProject | null>(null);
  const [previewingProject, setPreviewingProject] = useState<ResearchProject | null>(null);
  const managerProjects = useResearchProjectsByLab(mode === 'manager' ? labId : null);
  const studentProjects = useStudentResearchProjectsByLab(mode === 'student' ? labId : null);
  const { data: allProjects = [], isError, isLoading, refetch } =
    mode === 'student' ? studentProjects : managerProjects;
  const projects = allProjects.filter((project) => (
    scope === 'pending' ? project.approvalStatus === 'PENDING' && project.managerId !== currentUserId
      : scope === 'mine' ? project.managerId === currentUserId || project.secretaryId === currentUserId
        : true
  ));
  const createProject = useCreateResearchProject(labId);
  const updateProject = useUpdateResearchProject(labId);
  const submitProject = useSubmitResearchProject(labId);
  const deleteProject = useDeleteResearchProject(labId);
  const [deletingProject, setDeletingProject] = useState<ResearchProject | null>(null);
  const approveProject = useApproveResearchProject(labId);
  const rejectProject = useRejectResearchProject(labId);

  // The approver sees what waits for them first.
  const sortedProjects = canApprove
    ? [...projects].sort((a, b) => Number(b.approvalStatus === 'PENDING') - Number(a.approvalStatus === 'PENDING'))
    : projects;

  const showHeader = mode === 'student' || (canCreate && scope !== 'pending');
  const gap = showHeader ? 'mt-5' : '';

  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      {showHeader ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {/* The page heading already names the page; the list title is only needed in the member view. */}
            {mode === 'student' ? <h3 className="text-lg font-semibold text-slate-950">{t('research.project.listTitle')}</h3> : null}
          </div>
          {canCreate && scope !== 'pending' ? (
            <Button onClick={() => setIsCreateOpen(true)}>
              {t('research.project.createTitle')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState className={gap}>{t('research.project.listLoading')}</LoadingState>
      ) : isError ? (
        <ErrorState className={gap} onRetry={() => refetch()}>
          {t('research.project.listLoadFailed')}
        </ErrorState>
      ) : !projects.length ? (
        <EmptyState className={gap}>
          {mode === 'student'
            ? t('research.project.studentEmpty')
            : scope === 'pending' ? t('seniorDash.pendingEmpty')
              : scope === 'mine' ? t('seniorDash.mineEmpty') : t('research.project.empty')}
        </EmptyState>
      ) : (
        <div className={`${gap} grid gap-4 lg:grid-cols-2`}>
          {sortedProjects.map((project) => {
            const isOwn = currentUserId != null
              && (project.managerId === currentUserId || project.secretaryId === currentUserId);
            // A submitted project of someone else is only previewed by the approver: it has no detail page for them.
            const previewOnly = canApprove && project.approvalStatus === 'PENDING' && !isOwn;
            return (
              <ProjectCard
                actions={(
                  <>
                    {previewOnly ? (
                      <Button onClick={() => setPreviewingProject(project)} size="sm" variant="outline">
                        {t('projectReview.preview')}
                      </Button>
                    ) : (
                      <Link className={LINK_BUTTON_CLASS} to={projectDetailPath(basePath, project.id)}>
                        {t('common.viewDetails')}
                      </Link>
                    )}
                    {/* Only the lead or the secretary of a project edits it; the approver only decides. */}
                    {isOwn ? (
                      <Button onClick={() => setEditingProject(project)} size="sm" variant="outline">
                        {t('research.project.edit')}
                      </Button>
                    ) : null}
                    {mode === 'manager' && project.managerId === currentUserId
                      && (project.approvalStatus === 'DRAFT' || project.approvalStatus === 'REJECTED') ? (
                      <Button
                        loading={submitProject.isPending && submitProject.variables?.projectId === project.id}
                        onClick={() => submitProject.mutate({ projectId: project.id })}
                        size="sm"
                      >
                        {t('research.project.submit')}
                      </Button>
                    ) : null}
                  </>
                )}
                decisions={canApprove && project.approvalStatus === 'PENDING' ? (
                  <>
                    <Button onClick={() => setApprovingProject(project)} size="sm" variant="success">
                      {t('research.project.approve')}
                    </Button>
                    <Button onClick={() => setRejectingProject(project)} size="sm" variant="dangerOutline">
                      {t('research.project.reject')}
                    </Button>
                  </>
                ) : mode === 'manager' && project.managerId === currentUserId
                  && (project.approvalStatus === 'DRAFT' || project.approvalStatus === 'REJECTED') ? (
                  // Only the lead may delete, and only before the project was ever approved (the server enforces both).
                  <Button onClick={() => setDeletingProject(project)} size="sm" variant="dangerOutline">
                    {t('research.project.delete')}
                  </Button>
                ) : undefined}
                hideApproval={canApprove && project.managerId === currentUserId}
                key={project.id}
                project={project}
              />
            );
          })}
        </div>
      )}

      <ProjectPreviewDialog
        onApprove={(project) => { setPreviewingProject(null); setApprovingProject(project); }}
        onClose={() => setPreviewingProject(null)}
        onReject={(project) => { setPreviewingProject(null); setRejectingProject(project); }}
        project={previewingProject}
      />

      <ConfirmDialog
        confirmLabel={t('research.project.approveConfirm')}
        isOpen={approvingProject !== null}
        isPending={approveProject.isPending}
        message={t('research.project.approveMessage', undefined, { title: approvingProject?.title ?? '' })}
        onCancel={() => setApprovingProject(null)}
        onConfirm={() => {
          if (approvingProject) {
            approveProject.mutate({ projectId: approvingProject.id }, { onSettled: () => setApprovingProject(null) });
          }
        }}
        title={t('research.project.approveTitle')}
        variant="success"
      />

      <ConfirmDialog
        confirmLabel={t('research.project.delete')}
        isOpen={deletingProject !== null}
        isPending={deleteProject.isPending}
        message={t('research.project.deleteMessage', undefined, { title: deletingProject?.title ?? '' })}
        onCancel={() => setDeletingProject(null)}
        onConfirm={() => {
          if (deletingProject) {
            deleteProject.mutate({ projectId: deletingProject.id }, { onSettled: () => setDeletingProject(null) });
          }
        }}
        title={t('research.project.deleteTitle')}
        variant="danger"
      />

      <RejectProjectDialog
        isPending={rejectProject.isPending}
        onCancel={() => setRejectingProject(null)}
        onConfirm={(reason) => {
          if (rejectingProject) {
            rejectProject.mutate({ projectId: rejectingProject.id, reason }, { onSettled: () => setRejectingProject(null) });
          }
        }}
        project={rejectingProject}
      />

      {canCreate || editingProject ? (
        <>
          <CreateResearchProjectModal
            isOpen={isCreateOpen}
            isSubmitting={createProject.isPending}
            onClose={() => setIsCreateOpen(false)}
            onSubmit={(payload) => createProject.mutate(payload, { onSuccess: () => setIsCreateOpen(false) })}
          />
          <CreateResearchProjectModal
            project={editingProject}
            isOpen={Boolean(editingProject)}
            isSubmitting={updateProject.isPending}
            onClose={() => setEditingProject(null)}
            onSubmit={(payload) => {
              if (!editingProject) {
                return;
              }
              updateProject.mutate(
                { projectId: editingProject.id, payload },
                { onSuccess: () => setEditingProject(null) },
              );
            }}
          />
        </>
      ) : null}
    </section>
  );
}
