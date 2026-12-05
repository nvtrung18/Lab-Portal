import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '../../shared/api';
import { toast } from '../../shared/components';
import { translate, useI18n } from '../../shared/i18n';
import type { Response } from '../../shared/types';

/** A member of a project, as the project's own lead and secretary see them. */
export interface ProjectMember {
  userId: number;
  fullName: string | null;
  email: string;
  /** How the person joined: an admin assigned them or they applied and were accepted. */
  source: string;
  secretary: boolean;
}

const membersKey = (projectId: number) => ['research', 'project-members', projectId] as const;

export async function getProjectMembers(projectId: number): Promise<ProjectMember[]> {
  const response = await apiClient.get<Response<ProjectMember[]>>(`/api/research-projects/${projectId}/members`);
  return response.data.data;
}

/** A member always leaves with a successor who inherits their group roles and open tasks. */
export async function removeProjectMember(projectId: number, userId: number, successorUserId: number): Promise<void> {
  await apiClient.delete(`/api/research-projects/${projectId}/members/${userId}`, { params: { successorUserId } });
}

export function useProjectMembers(projectId: number | null) {
  return useQuery({
    queryKey: membersKey(projectId as number),
    queryFn: () => getProjectMembers(projectId as number),
    enabled: projectId != null,
    staleTime: 30_000,
  });
}

export function useRemoveProjectMember(projectId: number) {
  const queryClient = useQueryClient();
  const { locale } = useI18n();
  return useMutation({
    mutationFn: ({ userId, successorUserId }: { userId: number; successorUserId: number }) =>
      removeProjectMember(projectId, userId, successorUserId),
    onSuccess: () => {
      toast.success(translate('projectMembers.removed', locale));
      void queryClient.invalidateQueries({ queryKey: membersKey(projectId) });
    },
    onError: () => toast.error(translate('projectMembers.removeFailed', locale)),
  });
}
