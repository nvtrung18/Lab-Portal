import { Microscope, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeader } from '../../../shared/components';
import { useI18n, type Locale, translate } from '../../../shared/i18n';
import { useProjectCatalog, useUserApplications } from '../../application/hooks';
import { useCurrentUser } from '../../user/hooks';
import { ApplyModal } from '../components';

/** Label and enabled state of the apply button, given the latest application of the user to a project. */
function getApplyState(applicationStatus: string | undefined, locale: Locale) {
  if (applicationStatus === 'PENDING' || applicationStatus === 'REVIEWING') {
    return { disabled: true, label: translate('lab.application.pending', locale) };
  }

  if (applicationStatus === 'REJECTED') {
    return { disabled: false, label: translate('lab.application.resubmit', locale) };
  }

  return { disabled: false, label: translate('lab.application.apply', locale) };
}

/** Catalog of approved projects a Guest can apply to join. */
export function LabList() {
  const { locale, t } = useI18n();
  const { data: projects = [], isLoading, isError } = useProjectCatalog();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const { data: userApplications = [], isLoading: isLoadingApplications } =
    useUserApplications(currentUser?.id);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const joinedProjectIds = useMemo(
    () =>
      new Set(
        (currentUser?.projectMemberships ?? [])
          .filter((membership) => membership.approved)
          .map((membership) => membership.projectId),
      ),
    [currentUser],
  );

  const latestStatusByProject = useMemo(() => {
    const latest = new Map<number, string>();
    [...userApplications]
      .sort(
        (first, second) =>
          new Date(second.createdAt ?? second.updatedAt).getTime() -
          new Date(first.createdAt ?? first.updatedAt).getTime(),
      )
      .forEach((application) => {
        if (!latest.has(application.projectId)) {
          latest.set(application.projectId, application.status);
        }
      });
    return latest;
  }, [userApplications]);

  const availableProjects = useMemo(
    () => projects.filter((project) => !joinedProjectIds.has(project.id)),
    [joinedProjectIds, projects],
  );

  const visibleProjects = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase(locale);
    if (!term) return availableProjects;
    return availableProjects.filter((project) =>
      [project.title, project.description, project.managerName].some((value) =>
        value?.toLocaleLowerCase(locale).includes(term),
      ),
    );
  }, [availableProjects, locale, searchTerm]);

  const selectedProject = useMemo(
    () => availableProjects.find((project) => project.id === selectedProjectId),
    [availableProjects, selectedProjectId],
  );

  if (isLoading || isLoadingUser || isLoadingApplications) {
    return (
      <section className="space-y-4">
        <div className="h-7 w-28 animate-pulse rounded bg-slate-200" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white"
            />
          ))}
        </div>
      </section>
    );
  }

  if (isError) {
    return (
      <section className="rounded-lg border border-red-200 bg-white p-6 text-sm text-red-700 shadow-sm">
        {t('projectCatalog.loadFailed')}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl">
      <PageHeader
        actions={(
          <label className="relative block w-full sm:w-80" htmlFor="project-search">
            <span className="sr-only">{t('projectCatalog.searchLabel')}</span>
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-950 outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              id="project-search"
              placeholder={t('projectCatalog.searchPlaceholder')}
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </label>
        )}
        icon={Microscope}
        title={t('projectCatalog.title')}
      />
      <p className="my-4 text-sm tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
        {t('projectCatalog.count', undefined, { shown: visibleProjects.length, total: availableProjects.length })}
      </p>

      {visibleProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          {searchTerm.trim() ? t('projectCatalog.noSearchResults') : t('projectCatalog.empty')}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleProjects.map((project) => {
            const applyState = getApplyState(latestStatusByProject.get(project.id), locale);

            return (
              <article
                key={project.id}
                className="flex h-full flex-col rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-shadow hover:shadow-md dark:bg-slate-900 dark:ring-slate-800"
              >
                <h3 className="break-words text-base font-semibold text-slate-950 dark:text-white">
                  {project.title}
                </h3>
                {project.description ? (
                  <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
                    {project.description}
                  </p>
                ) : null}
                <dl className="mt-4 flex-1 text-sm">
                  <dt className="text-slate-500">{t('projectCatalog.lead')}</dt>
                  <dd className="break-words font-medium text-slate-950 dark:text-white">
                    {project.managerName || t('common.notUpdated')}
                  </dd>
                </dl>
                <button
                  type="button"
                  className="app-button app-button-primary mt-5 min-h-11 w-full rounded-md px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={applyState.disabled}
                  onClick={() => setSelectedProjectId(project.id)}
                >
                  {applyState.label}
                </button>
              </article>
            );
          })}
        </div>
      )}

      <ApplyModal
        projectId={selectedProjectId}
        projectTitle={selectedProject?.title}
        onClose={() => setSelectedProjectId(null)}
      />
    </section>
  );
}
