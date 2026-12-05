import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { toast } from '../../../shared/components';
import { translate, translateBackendMessage } from '../../../shared/i18n';
import {
  assignProjectMember,
  getAdminProjects,
  getProjectMembers,
  removeProjectMember,
  replaceProjectLead,
  setProjectSecretary,
} from '../api/projects.api';
import { ADMIN_USERS_QUERY_KEY } from './useAdminUsers';

const ADMIN_PROJECTS_QUERY_KEY = ['adminProjects'] as const;
const projectMembersKey = (projectId: number) => ['adminProjects', projectId, 'members'] as const;

export function useAdminProjects() {
  return useQuery({ queryKey: ADMIN_PROJECTS_QUERY_KEY, queryFn: getAdminProjects, staleTime: 30 * 1000 });
}

export function useProjectMembers(projectId: number | null) {
  return useQuery({
    queryKey: projectMembersKey(projectId as number),
    queryFn: () => getProjectMembers(projectId as number),
    enabled: projectId != null,
    staleTime: 15 * 1000,
  });
}

/** Every project change refreshes the project list, its members and the user roles it may have touched. */
function useProjectChange<TVariables extends { projectId: number }>(
  mutationFn: (variables: TVariables) => Promise<unknown>,
  successKey: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (_result, variables) => {
      toast.success(translate(successKey));
      void queryClient.invalidateQueries({ queryKey: ADMIN_PROJECTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: projectMembersKey(variables.projectId) });
      void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
    },
    onError: (error: { response?: { data?: { message?: string } } }) => {
      toast.error(translateBackendMessage(error?.response?.data?.message) ?? translate('governance.failed'));
    },
  });
}

export function useReplaceProjectLead() {
  return useProjectChange(
    (v: { projectId: number; newLeadUserId: number }) => replaceProjectLead(v.projectId, v.newLeadUserId),
    'governance.projectLeadReplaced',
  );
}

export function useSetProjectSecretary() {
  return useProjectChange(
    (v: { projectId: number; secretaryUserId: number | null }) => setProjectSecretary(v.projectId, v.secretaryUserId),
    'governance.secretaryUpdated',
  );
}

export function useAssignProjectMember() {
  return useProjectChange(
    (v: { projectId: number; userId: number }) => assignProjectMember(v.projectId, v.userId),
    'governance.memberAssigned',
  );
}

export function useRemoveProjectMember() {
  return useProjectChange(
    (v: { projectId: number; userId: number; successorUserId: number }) =>
      removeProjectMember(v.projectId, v.userId, v.successorUserId),
    'governance.memberRemoved',
  );
}
