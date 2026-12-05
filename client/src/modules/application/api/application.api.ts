import { apiClient } from '../../../shared/api';
import type { Response } from '../../../shared/types';

export type ApplicationStatus = 'PENDING' | 'REVIEWING' | 'APPROVED' | 'REJECTED';

export interface ApplicationResponse {
  id: number;
  userId: number;
  applicantName: string | null;
  applicantEmail: string;
  /** Project the user applied to join. */
  projectId: number;
  projectTitle: string;
  /** Reason given by the project lead when the application was rejected. */
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  cvUrl?: string | null;
  cvFileUrl?: string | null;
  cvFileName?: string | null;
  cvContentType?: string | null;
  cvSize?: number | null;
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
}

interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

/** Applications to the projects the current user leads. */
export async function getApplications(): Promise<ApplicationResponse[]> {
  const response =
    await apiClient.get<Response<PageResponse<ApplicationResponse>>>(
      '/api/applications',
    );

  return response.data.data.content;
}

export async function getApplicationsByUser(
  userId: number,
): Promise<ApplicationResponse[]> {
  const response =
    await apiClient.get<Response<PageResponse<ApplicationResponse>>>(
      `/api/applications/users/${userId}`,
    );

  return response.data.data.content;
}

export async function applyToProject(
  projectId: number,
  payload: { cvUrl?: string; cvFile?: File | null },
): Promise<ApplicationResponse> {
  const form = new FormData();
  if (payload.cvUrl) form.append('cvUrl', payload.cvUrl);
  if (payload.cvFile) form.append('cvFile', payload.cvFile);
  const response = await apiClient.post<Response<ApplicationResponse>>(
    `/api/applications/projects/${projectId}/apply`,
    form,
  );

  return response.data.data;
}

/** Rejecting needs a reason; the applicant may apply again afterwards. */
export async function reviewApplication(
  appId: number,
  status: Extract<ApplicationStatus, 'APPROVED' | 'REJECTED'>,
  rejectionReason?: string,
): Promise<ApplicationResponse> {
  const response = await apiClient.put<Response<ApplicationResponse>>(
    `/api/applications/${appId}/review`,
    { status, rejectionReason },
  );

  return response.data.data;
}

export interface ProjectCatalogItem {
  id: number;
  title: string;
  description?: string | null;
  managerName?: string | null;
  status: string;
}

/** Approved projects a Guest may apply to join. */
export async function getProjectCatalog(): Promise<ProjectCatalogItem[]> {
  const response = await apiClient.get<Response<ProjectCatalogItem[]>>(
    '/api/research-projects/catalog',
  );

  return response.data.data;
}
