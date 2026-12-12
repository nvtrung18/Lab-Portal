import { useLocation } from 'react-router-dom';

export type ProjectsBasePath = '/app/my-projects' | '/app/research' | '/admin/my-projects';

/**
 * Project pages are reachable from two menu entries of the Senior Manager ("Review projects" and "My projects"),
 * and from "My projects" of the admin portal. Detail pages keep the entry the user came from, so the menu, the page
 * title and every inner link stay together.
 */
export function useProjectsBasePath(): ProjectsBasePath {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin/my-projects')) return '/admin/my-projects';
  return pathname.startsWith('/app/my-projects') ? '/app/my-projects' : '/app/research';
}

/** Whether the base is a "My projects" entry (of either portal). */
export function isMyProjectsBase(base: ProjectsBasePath) {
  return base !== '/app/research';
}

/** `/app/research/projects/:id` for the shared pages, `<base>/:id` under "My projects". */
export function projectDetailPath(base: ProjectsBasePath, projectId: number | string) {
  return base === '/app/research' ? `${base}/projects/${projectId}` : `${base}/${projectId}`;
}

export function groupDetailPath(base: ProjectsBasePath, projectId: number | string, groupId: number | string) {
  return `${projectDetailPath(base, projectId)}/groups/${groupId}`;
}
