import { apiClient } from '../../../shared/api';
import { getStoredLocale, translate } from '../../../shared/i18n';
import type { Response } from '../../../shared/types';
export { getProjectDashboardStats } from './dashboardApi';
export * from './taskApi';
import type {
  CreateGroupPayload,
  CreateProjectPayload,
  CreateResearchLogPayload,
  CreateResearchGroupPayload,
  UpdateResearchGroupPayload,
  CreateResearchProjectPayload,
  CreateMilestonePayload,
  CreateTaskPayload,
  UpdateMilestonePayload,
  CreateTopicPayload,
  ResearchMilestone,
  RawResearchTask,
  ResearchTask,
  TaskColumn,
  ResearchEligibleStudent,
  ResearchGroup,
  ResearchProject,
  ResearchEvaluation,
  RawResearchEvaluation,
  ResearchLog,
  ResearchLogFilters,
  RawResearchLog,
  ResearchProduct,
  RawResearchProduct,
  ResearchTopic,
  ResearchReport,
  ResearchReportComment,
  SubmitProductPayload,
  SubmitEvaluationPayload,
  SubmitReportPayload,
  ReplaceReportPayload,
  ManagerReportDecision,
  LeaderReportDecision,
} from '../types';
import { normalizeTask } from '../taskBoardHelpers';

export * from './researchGroupApi';

type PageLike<T> = {
  items?: T[];
  content?: T[];
  data?: T[];
  totalElements?: number;
};

function unwrapData<T>(responseBody: Response<T> | T | null | undefined): T | null {
  if (responseBody && typeof responseBody === 'object' && 'data' in responseBody) {
    return (responseBody as Response<T>).data ?? null;
  }

  return responseBody ?? null;
}

function unwrapArray<T>(responseBody: Response<T[]> | T[] | PageLike<T> | null | undefined): T[] {
  const data = unwrapData<T[] | PageLike<T>>(responseBody);

  if (Array.isArray(data)) {
    return data;
  }

  if (data && typeof data === 'object') {
    if (Array.isArray(data.items)) {
      return data.items;
    }

    if (Array.isArray(data.content)) {
      return data.content;
    }

    if (Array.isArray(data.data)) {
      return data.data;
    }
  }

  return [];
}

function unwrapObject<T>(responseBody: Response<T> | T | null | undefined): T {
  const data = unwrapData<T>(responseBody);

  if (data == null) {
    throw new Error('API response does not contain data');
  }

  return data;
}

/** Project Manager sends a draft (or a rejected/edited project) to Senior Manager for approval. */
export async function submitResearchProject(projectId: number): Promise<ResearchProject> {
  const response = await apiClient.post<Response<ResearchProject>>(`/api/research-projects/${projectId}/submit`);
  return unwrapObject<ResearchProject>(response.data);
}

/** Only the lead of a draft or rejected project that was never approved may delete it. */
export async function deleteResearchProject(projectId: number): Promise<void> {
  await apiClient.delete(`/api/research-projects/${projectId}`);
}

export async function approveResearchProject(projectId: number): Promise<ResearchProject> {
  const response = await apiClient.post<Response<ResearchProject>>(`/api/research-projects/${projectId}/approve`);
  return unwrapObject<ResearchProject>(response.data);
}

export async function rejectResearchProject(projectId: number, reason: string): Promise<ResearchProject> {
  const response = await apiClient.post<Response<ResearchProject>>(
    `/api/research-projects/${projectId}/reject`,
    { reason },
  );
  return unwrapObject<ResearchProject>(response.data);
}

export async function getResearchProjectsByLab(labId: number): Promise<ResearchProject[]> {
  const response = await apiClient.get<Response<ResearchProject[]>>(`/api/labs/${labId}/research-projects`);
  return unwrapArray<ResearchProject>(response.data);
}

export async function createResearchProject(payload: CreateResearchProjectPayload): Promise<ResearchProject> {
  const response = await apiClient.post<Response<ResearchProject>>('/api/research-projects', payload);
  return unwrapObject<ResearchProject>(response.data);
}

export async function updateResearchProject(
  projectId: number,
  payload: CreateResearchProjectPayload,
): Promise<ResearchProject> {
  const response = await apiClient.put<Response<ResearchProject>>(`/api/research-projects/${projectId}`, payload);
  return unwrapObject<ResearchProject>(response.data);
}

export async function getResearchProject(projectId: number): Promise<ResearchProject> {
  const response = await apiClient.get<Response<ResearchProject>>(`/api/research-projects/${projectId}`);
  return unwrapObject<ResearchProject>(response.data);
}

export async function getResearchLogs(
  projectId: number,
  filters: ResearchLogFilters = {},
  page = 0,
  size = 20,
): Promise<ResearchLog[]> {
  const response = await apiClient.get<Response<RawResearchLog[]>>(`/api/projects/${projectId}/logs`, {
    params: {
      groupId: filters.groupId || undefined,
      milestoneId: filters.milestoneId || undefined,
      taskId: filters.taskId || undefined,
      authorId: filters.authorId || undefined,
      logType: filters.logType || undefined,
      page,
      size,
    },
  });
  return unwrapArray<RawResearchLog>(response.data).map(normalizeResearchLog);
}

export async function createResearchLog(payload: CreateResearchLogPayload): Promise<ResearchLog> {
  const response = await apiClient.post<Response<RawResearchLog>>('/api/logs', payload);
  return normalizeResearchLog(unwrapObject<RawResearchLog>(response.data));
}

function normalizeResearchLog(log: RawResearchLog): ResearchLog {
  return {
    id: log.id,
    projectId: log.projectId ?? log.project_id ?? 0,
    groupId: log.groupId ?? log.group_id ?? null,
    groupName: log.groupName ?? log.group_name ?? null,
    milestoneId: log.milestoneId ?? log.milestone_id ?? null,
    milestoneTitle: log.milestoneTitle ?? log.milestone_title ?? null,
    taskId: log.taskId ?? log.task_id ?? null,
    taskTitle: log.taskTitle ?? log.task_title ?? null,
    authorId: log.authorId ?? log.author_id ?? 0,
    authorName: log.authorName ?? log.author_name ?? null,
    authorRole: log.authorRole ?? log.author_role ?? null,
    groupRole: log.groupRole ?? log.group_role ?? null,
    logType: log.logType ?? log.log_type ?? 'MANUAL',
    workDate: log.workDate ?? log.work_date ?? '',
    durationMinutes: log.durationMinutes ?? log.duration_minutes ?? 0,
    content: log.content ?? '',
    result: log.result ?? null,
    problem: log.problem ?? null,
    nextPlan: log.nextPlan ?? log.next_plan ?? null,
    evidenceLink: log.evidenceLink ?? log.evidence_link ?? null,
    visibility: log.visibility ?? 'GROUP',
    createdAt: log.createdAt ?? log.created_at ?? null,
    updatedAt: log.updatedAt ?? log.updated_at ?? null,
  };
}

export async function getEvaluationsByProject(projectId: number): Promise<ResearchEvaluation[]> {
  const response = await apiClient.get<Response<RawResearchEvaluation[]>>(`/api/projects/${projectId}/evaluations`);
  return unwrapArray<RawResearchEvaluation>(response.data).map(normalizeEvaluation);
}

export async function submitEvaluation(payload: SubmitEvaluationPayload): Promise<ResearchEvaluation> {
  const response = await apiClient.post<Response<RawResearchEvaluation>>('/api/evaluations', payload);
  return normalizeEvaluation(unwrapObject<RawResearchEvaluation>(response.data));
}

function normalizeEvaluation(evaluation: RawResearchEvaluation): ResearchEvaluation {
  return {
    id: evaluation.id,
    projectId: evaluation.projectId ?? evaluation.project_id ?? 0,
    groupId: evaluation.groupId ?? evaluation.group_id ?? null,
    groupName: evaluation.groupName ?? evaluation.group_name ?? null,
    studentId: evaluation.studentId ?? evaluation.student_id ?? 0,
    studentName: evaluation.studentName ?? evaluation.student_name ?? null,
    evaluatorId: evaluation.evaluatorId ?? evaluation.evaluator_id ?? null,
    evaluatorName: evaluation.evaluatorName ?? evaluation.evaluator_name ?? null,
    contributionScore: evaluation.contributionScore ?? evaluation.contribution_score ?? 0,
    taskScore: evaluation.taskScore ?? evaluation.task_score ?? 0,
    reportScore: evaluation.reportScore ?? evaluation.report_score ?? 0,
    productScore: evaluation.productScore ?? evaluation.product_score ?? 0,
    attitudeScore: evaluation.attitudeScore ?? evaluation.attitude_score ?? 0,
    totalScore: evaluation.totalScore ?? evaluation.total_score ?? 0,
    lecturerComment: evaluation.lecturerComment ?? evaluation.lecturer_comment ?? null,
    createdAt: evaluation.createdAt ?? evaluation.created_at ?? null,
    updatedAt: evaluation.updatedAt ?? evaluation.updated_at ?? null,
  };
}

export async function getProductsByProject(projectId: number): Promise<ResearchProduct[]> {
  const response = await apiClient.get<Response<RawResearchProduct[]>>(`/api/projects/${projectId}/products`);
  return unwrapArray<RawResearchProduct>(response.data).map(normalizeProduct);
}

export async function submitProduct(
  payload: SubmitProductPayload,
  onUploadProgress?: (percent: number) => void,
): Promise<ResearchProduct> {
  const formData = new FormData();
  formData.append('projectId', String(payload.projectId));
  if (payload.groupId) {
    formData.append('groupId', String(payload.groupId));
  }
  formData.append('productType', payload.productType);
  formData.append('title', payload.title);
  if (payload.description) {
    formData.append('description', payload.description);
  }
  if (payload.externalLink) {
    formData.append('externalLink', payload.externalLink);
  }
  if (payload.file) {
    formData.append('file', payload.file);
  }

  const response = await apiClient.post<Response<RawResearchProduct>>('/api/products', formData, {
    onUploadProgress: (event) => {
      if (event.total) {
        onUploadProgress?.(Math.min(100, Math.round((event.loaded * 100) / event.total)));
      }
    },
  });
  return normalizeProduct(unwrapObject<RawResearchProduct>(response.data));
}

function normalizeProduct(product: RawResearchProduct): ResearchProduct {
  return {
    id: product.id,
    projectId: product.projectId ?? product.project_id ?? 0,
    groupId: product.groupId ?? product.group_id ?? null,
    submittedById: product.submittedById ?? product.submitted_by_id ?? null,
    submittedByName: product.submittedByName ?? product.submitted_by_name ?? null,
    submittedByEmail: product.submittedByEmail ?? product.submitted_by_email ?? null,
    productType: product.productType ?? product.product_type ?? 'OTHER',
    title: product.title ?? translate('research.product.title', getStoredLocale()),
    description: product.description ?? null,
    fileUrl: product.fileUrl ?? product.file_url ?? null,
    fileName: product.fileName ?? product.file_name ?? null,
    fileType: product.fileType ?? product.file_type ?? null,
    fileSize: product.fileSize ?? product.file_size ?? null,
    externalLink: product.externalLink ?? product.external_link ?? null,
    version: product.version ?? 1,
    status: product.status ?? 'SUBMITTED',
    submittedAt: product.submittedAt ?? product.submitted_at ?? null,
    createdAt: product.createdAt ?? product.created_at ?? null,
    updatedAt: product.updatedAt ?? product.updated_at ?? null,
  };
}

export async function getMilestonesByProject(projectId: number): Promise<ResearchMilestone[]> {
  const response = await apiClient.get<Response<ResearchMilestone[]>>(`/api/projects/${projectId}/milestones`);
  return unwrapArray<ResearchMilestone>(response.data);
}

export async function getMilestone(milestoneId: number): Promise<ResearchMilestone> {
  const response = await apiClient.get<Response<ResearchMilestone>>(`/api/milestones/${milestoneId}`);
  return unwrapObject<ResearchMilestone>(response.data);
}

export async function getTasksByMilestone(milestoneId: number): Promise<ResearchTask[]> {
  const response = await apiClient.get<Response<RawResearchTask[]>>(`/api/milestones/${milestoneId}/tasks`);
  return unwrapArray<RawResearchTask>(response.data).map(normalizeTask);
}

export async function createTask(milestoneId: number, payload: CreateTaskPayload): Promise<ResearchTask> {
  const response = await apiClient.post<Response<RawResearchTask>>(`/api/milestones/${milestoneId}/tasks`, payload);
  return normalizeTask(unwrapObject<RawResearchTask>(response.data));
}

export async function updateTaskStatus(taskId: number, status: TaskColumn): Promise<ResearchTask> {
  const response = await apiClient.put<Response<RawResearchTask>>(`/api/tasks/${taskId}/status`, { status });
  return normalizeTask(unwrapObject<RawResearchTask>(response.data));
}

export async function getReportsByMilestone(milestoneId: number): Promise<ResearchReport[]> {
  const response = await apiClient.get<Response<ResearchReport[]>>(`/api/milestones/${milestoneId}/reports`);
  return unwrapArray<ResearchReport>(response.data);
}

export async function getMyReportsByMilestone(milestoneId: number): Promise<ResearchReport[]> {
  const response = await apiClient.get<Response<ResearchReport[]>>(`/api/milestones/${milestoneId}/reports/me`);
  return unwrapArray<ResearchReport>(response.data);
}

export async function getReportsByTask(taskId: number): Promise<ResearchReport[]> {
  const response = await apiClient.get<Response<ResearchReport[]>>(`/api/tasks/${taskId}/reports`);
  return unwrapArray<ResearchReport>(response.data);
}

export async function downloadReportFile(reportId: number): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/api/reports/${reportId}/file`, {
    responseType: 'blob',
  });
  return response.data;
}

export async function getPendingManagerReports(labId: number): Promise<ResearchReport[]> {
  const response = await apiClient.get<Response<ResearchReport[]>>(`/api/labs/${labId}/reports/pending-review`);
  return unwrapArray<ResearchReport>(response.data);
}

export async function submitReport(
  payload: SubmitReportPayload,
  onUploadProgress?: (percent: number) => void,
): Promise<ResearchReport> {
  const formData = new FormData();
  formData.append('taskId', String(payload.taskId));
  formData.append('title', payload.title);
  formData.append('contentDone', payload.contentDone);
  formData.append('result', payload.result);
  formData.append('difficulty', payload.difficulty);
  formData.append('nextPlan', payload.nextPlan);
  formData.append('selfAssessment', payload.selfAssessment);
  if (payload.evidenceLink) {
    formData.append('evidenceLink', payload.evidenceLink);
  }
  formData.append('file', payload.file);

  const response = await apiClient.post<Response<ResearchReport>>('/api/reports', formData, {
    onUploadProgress: (event) => {
      if (event.total) {
        onUploadProgress?.(Math.min(100, Math.round((event.loaded * 100) / event.total)));
      }
    },
  });
  return unwrapObject<ResearchReport>(response.data);
}

export async function replaceReport(
  reportId: number,
  payload: ReplaceReportPayload,
  onUploadProgress?: (percent: number) => void,
): Promise<ResearchReport> {
  const formData = new FormData();
  formData.append('title', payload.title);
  formData.append('contentDone', payload.contentDone);
  formData.append('result', payload.result);
  formData.append('difficulty', payload.difficulty);
  formData.append('nextPlan', payload.nextPlan);
  formData.append('selfAssessment', payload.selfAssessment);
  if (payload.evidenceLink) {
    formData.append('evidenceLink', payload.evidenceLink);
  }
  if (payload.file) {
    formData.append('file', payload.file);
  }

  const response = await apiClient.patch<Response<ResearchReport>>(`/api/reports/${reportId}/replace`, formData, {
    onUploadProgress: (event) => {
      if (event.total) {
        onUploadProgress?.(Math.min(100, Math.round((event.loaded * 100) / event.total)));
      }
    },
  });
  return unwrapObject<ResearchReport>(response.data);
}

export async function getReportComments(reportId: number): Promise<ResearchReportComment[]> {
  const response = await apiClient.get<Response<ResearchReportComment[]>>(`/api/reports/${reportId}/comments`);
  return unwrapArray<ResearchReportComment>(response.data);
}

export async function addReportComment(reportId: number, content: string): Promise<ResearchReportComment> {
  const response = await apiClient.post<Response<ResearchReportComment>>(`/api/reports/${reportId}/comments`, {
    content,
  });
  return unwrapObject<ResearchReportComment>(response.data);
}

export async function leaderReviewReport(
  reportId: number,
  decision: LeaderReportDecision,
  comment: string,
): Promise<{ id: number; status: string; version: number }> {
  const response = await apiClient.patch<{ message: string; report: { id: number; status: string; version: number } }>(`/api/reports/${reportId}/leader-review`, {
    decision,
    comment,
  });
  return response.data.report;
}

export async function managerReviewReport(
  reportId: number,
  decision: ManagerReportDecision,
  comment: string,
): Promise<{ id: number; status: string; version: number }> {
  const response = await apiClient.patch<{ message: string; report: { id: number; status: string; version: number } }>(`/api/reports/${reportId}/manager-review`, {
    decision,
    comment,
  });
  return response.data.report;
}

export async function downloadProductFile(productId: number): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/api/products/${productId}/file`, {
    responseType: 'blob',
  });
  return response.data;
}

export async function createMilestone(payload: CreateMilestonePayload): Promise<ResearchMilestone> {
  const response = await apiClient.post<Response<ResearchMilestone>>('/api/milestones', payload);
  return unwrapObject<ResearchMilestone>(response.data);
}

export async function updateMilestone(
  milestoneId: number,
  payload: UpdateMilestonePayload,
): Promise<ResearchMilestone> {
  const response = await apiClient.put<Response<ResearchMilestone>>(`/api/milestones/${milestoneId}`, payload);
  return unwrapObject<ResearchMilestone>(response.data);
}

export async function getResearchTopicsByLab(labId: number): Promise<ResearchTopic[]> {
  const response = await apiClient.get<Response<ResearchTopic[]>>(`/api/labs/${labId}/research-topics`);
  return unwrapArray<ResearchTopic>(response.data);
}

export async function createResearchTopic(payload: CreateTopicPayload): Promise<ResearchTopic> {
  const response = await apiClient.post<Response<ResearchTopic>>('/api/research-topics', payload);
  return unwrapObject<ResearchTopic>(response.data);
}

export async function getGroupsByTopic(topicId: number): Promise<ResearchGroup[]> {
  const response = await apiClient.get<Response<ResearchGroup[]>>(`/api/research-topics/${topicId}/groups`);
  return unwrapArray<ResearchGroup>(response.data);
}

export async function getGroupsByLab(labId: number): Promise<ResearchGroup[]> {
  const response = await apiClient.get<Response<ResearchGroup[]>>(`/api/labs/${labId}/groups`);
  return unwrapArray<ResearchGroup>(response.data);
}

export async function getResearchGroupsByProject(projectId: number): Promise<ResearchGroup[]> {
  const response = await apiClient.get<Response<ResearchGroup[]>>(`/api/research-projects/${projectId}/groups`);
  return unwrapArray<ResearchGroup>(response.data);
}

export async function getMyResearchGroupsByLab(labId: number): Promise<ResearchGroup[]> {
  const response = await apiClient.get<Response<ResearchGroup[]>>(`/api/labs/${labId}/research-groups/me`);
  return unwrapArray<ResearchGroup>(response.data);
}

export async function getResearchEligibleStudents(labId: number): Promise<ResearchEligibleStudent[]> {
  const response = await apiClient.get<Response<ResearchEligibleStudent[]>>(
    `/api/labs/${labId}/research-eligible-students`,
  );
  return unwrapArray<ResearchEligibleStudent>(response.data);
}

export async function createGroup(payload: CreateGroupPayload): Promise<ResearchGroup> {
  const response = await apiClient.post<Response<ResearchGroup>>('/api/groups', payload);
  return unwrapObject<ResearchGroup>(response.data);
}

export async function createResearchGroup(payload: CreateResearchGroupPayload): Promise<ResearchGroup> {
  const response = await apiClient.post<Response<ResearchGroup>>('/api/research-groups', payload);
  return unwrapObject<ResearchGroup>(response.data);
}

export async function updateResearchGroup(
  groupId: number,
  payload: UpdateResearchGroupPayload,
): Promise<ResearchGroup> {
  const response = await apiClient.put<Response<ResearchGroup>>(`/api/research-groups/${groupId}`, payload);
  return unwrapObject<ResearchGroup>(response.data);
}

export async function getProjectsByGroup(groupId: number): Promise<ResearchProject[]> {
  const response = await apiClient.get<Response<ResearchProject[]>>(`/api/groups/${groupId}/projects`);
  return unwrapArray<ResearchProject>(response.data);
}

export async function createProject(payload: CreateProjectPayload): Promise<ResearchProject> {
  const response = await apiClient.post<Response<ResearchProject>>('/api/projects', payload);
  return unwrapObject<ResearchProject>(response.data);
}
