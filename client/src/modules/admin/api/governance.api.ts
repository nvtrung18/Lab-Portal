import { apiClient } from '../../../shared/api';
import type { Response } from '../../../shared/types';
import type { AdminUser } from './admin.api';

/** Root lists every user so it can pick who becomes an admin. */
export async function getRootUsers(): Promise<AdminUser[]> {
  const response = await apiClient.get<Response<AdminUser[]>>('/api/root/users');
  return response.data.data;
}

export async function grantAdmin(userId: number): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>('/api/root/admins', { userId });
  return response.data.data;
}

/** The successor (and the new Lab Head when the Lab Head leaves) may be null: the position is then left empty. */
export async function revokeAdmin(
  userId: number,
  successorUserId: number | null,
  newLabHeadUserId?: number | null,
): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(`/api/root/admins/${userId}/revoke`, {
    successorUserId,
    newLabHeadUserId: newLabHeadUserId ?? null,
  });
  return response.data.data;
}

export async function assignLabHead(userId: number): Promise<AdminUser> {
  const response = await apiClient.put<Response<AdminUser>>('/api/root/lab-head', { userId });
  return response.data.data;
}

/** Lab Head names the Senior Manager, who approves projects. */
export async function assignProjectApprover(userId: number): Promise<AdminUser> {
  const response = await apiClient.put<Response<AdminUser>>('/api/lab-head/project-approver', { userId });
  return response.data.data;
}

export async function grantProjectLead(userId: number): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(`/api/admin/users/${userId}/project-lead`);
  return response.data.data;
}

/** The successor may be left out when the user leads no approved or submitted project (the server checks). */
export async function revokeProjectLead(userId: number, successorUserId: number | null): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(
    `/api/admin/users/${userId}/project-lead/revoke`,
    { successorUserId },
  );
  return response.data.data;
}

/** Root may take any role from any member; these mirror the admin endpoints, which Root cannot reach. */
export async function rootRevokeProjectLead(userId: number, successorUserId: number | null): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(
    `/api/root/users/${userId}/project-lead/revoke`,
    { successorUserId },
  );
  return response.data.data;
}

/** Root takes LAB_HEAD away without naming another; the user stays an admin. */
export async function rootVacateLabHead(userId: number): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(`/api/root/users/${userId}/lab-head/revoke`);
  return response.data.data;
}

/** Root takes the Senior Manager role away without naming another. */
export async function rootVacateProjectApprover(userId: number): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>(`/api/root/users/${userId}/project-approver/revoke`);
  return response.data.data;
}

export async function rootRemoveFacilityManager(userId: number): Promise<AdminUser> {
  const response = await apiClient.delete<Response<AdminUser>>(`/api/root/facility-managers/${userId}`);
  return response.data.data;
}

/** Removing the Senior Manager means naming the next one. */
export async function rootAssignProjectApprover(userId: number): Promise<AdminUser> {
  const response = await apiClient.put<Response<AdminUser>>('/api/root/project-approver', { userId });
  return response.data.data;
}

export async function getFacilityManagers(): Promise<AdminUser[]> {
  const response = await apiClient.get<Response<AdminUser[]>>('/api/admin/facility-managers');
  return response.data.data;
}

export async function addFacilityManager(userId: number): Promise<AdminUser> {
  const response = await apiClient.post<Response<AdminUser>>('/api/admin/facility-managers', { userId });
  return response.data.data;
}

export async function removeFacilityManager(userId: number): Promise<AdminUser> {
  const response = await apiClient.delete<Response<AdminUser>>(`/api/admin/facility-managers/${userId}`);
  return response.data.data;
}
