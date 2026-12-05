import { apiClient } from '../../../shared/api';
import type { Response } from '../../../shared/types';

export interface AdminProject {
  id: number;
  title: string;
  approvalStatus?: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  managerId?: number | null;
  managerName?: string | null;
  secretaryId?: number | null;
  secretaryName?: string | null;
}

export interface AdminProjectMember {
  userId: number;
  fullName: string | null;
  email: string;
  source: string;
  secretary: boolean;
}

/** Admins see every project, whatever its approval state. */
export async function getAdminProjects(): Promise<AdminProject[]> {
  const response = await apiClient.get<Response<AdminProject[]>>('/api/research-projects');
  return response.data.data;
}

export async function getProjectMembers(projectId: number): Promise<AdminProjectMember[]> {
  const response = await apiClient.get<Response<AdminProjectMember[]>>(
    `/api/admin/research-projects/${projectId}/members`,
  );
  return response.data.data;
}

export async function replaceProjectLead(projectId: number, newLeadUserId: number): Promise<AdminProject> {
  const response = await apiClient.put<Response<AdminProject>>(
    `/api/admin/research-projects/${projectId}/lead`,
    { newLeadUserId },
  );
  return response.data.data;
}

/** Passing null clears the secretary: the role may stay empty. */
export async function setProjectSecretary(projectId: number, secretaryUserId: number | null): Promise<AdminProject> {
  const response = await apiClient.put<Response<AdminProject>>(
    `/api/admin/research-projects/${projectId}/secretary`,
    { secretaryUserId },
  );
  return response.data.data;
}

export async function assignProjectMember(projectId: number, userId: number): Promise<AdminProjectMember> {
  const response = await apiClient.post<Response<AdminProjectMember>>(
    `/api/admin/research-projects/${projectId}/members`,
    { userId },
  );
  return response.data.data;
}

/** A member always leaves with a successor who inherits their group roles and open tasks. */
export async function removeProjectMember(
  projectId: number,
  userId: number,
  successorUserId: number,
): Promise<void> {
  await apiClient.delete(`/api/research-projects/${projectId}/members/${userId}`, {
    params: { successorUserId },
  });
}
