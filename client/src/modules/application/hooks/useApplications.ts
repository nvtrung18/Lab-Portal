import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '../../../shared/api';
import { getApplications, getApplicationsByUser, getProjectCatalog } from '../api';

export const APPLICATIONS_QUERY_KEY = queryKeys.applications.all;

/** Applications to the projects the current user leads. */
export function useApplications() {
  return useQuery({
    queryKey: APPLICATIONS_QUERY_KEY,
    queryFn: getApplications,
    staleTime: 60 * 1000,
  });
}

export function useUserApplications(userId?: number | null) {
  return useQuery({
    queryKey: queryKeys.applications.user(userId as number),
    queryFn: () => getApplicationsByUser(userId as number),
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
  });
}

export function useProjectCatalog() {
  return useQuery({
    queryKey: ['projects', 'catalog'] as const,
    queryFn: getProjectCatalog,
    staleTime: 60 * 1000,
  });
}
