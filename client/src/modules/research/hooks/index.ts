import axios from 'axios';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '../../../shared/api';
import { toast } from '../../../shared/components';
import { getStoredLocale, translate, translateBackendMessage } from '../../../shared/i18n';
import {
  createGroup,
  createMilestone,
  updateMilestone,
  createProject,
  createResearchGroup,
  updateResearchGroup,
  createResearchProject,
  updateResearchProject,
  deleteResearchProject,
  submitResearchProject,
  approveResearchProject,
  rejectResearchProject,
  createResearchLog,
  getResearchEligibleStudents,
  getResearchGroupsByProject,
  getMyResearchGroupsByLab,
  getMilestone,
  getMilestonesByProject,
  getTasksByMilestone,
  getReportsByMilestone,
  getMyReportsByMilestone,
  getReportsByTask,
  getPendingManagerReports,
  getReportComments,
  addReportComment,
  leaderReviewReport,
  managerReviewReport,
  updateTaskStatus,
  createTask,
  getResearchProject,
  getProjectDashboardStats,
  getResearchLogs,
  getEvaluationsByProject,
  submitEvaluation,
  getProductsByProject,
  submitProduct,
  getResearchProjectsByLab,
  createResearchTopic,
  getGroupsByTopic,
  getProjectsByGroup,
  getResearchTopicsByLab,
  getProjectTaskBoard,
  getProjectTaskBacklog,
  submitTaskProposal,
  approveTaskProposal,
  rejectTaskProposal,
  getTaskProposals,
} from '../api';
import {
  getGroupEvaluations,
  getGroupMilestones,
  getGroupProducts,
  getGroupReports,
  getGroupResearchLogs,
  getGroupTasks,
  getMyGroupMilestones,
  getMyGroupReports,
  getMyGroupTasks,
  getResearchGroup,
  getResearchGroupMembers,
} from '../api/researchGroupApi';
import type {
  CreateGroupPayload,
  CreateProjectPayload,
  CreateResearchGroupPayload,
  UpdateResearchGroupPayload,
  CreateResearchProjectPayload,
  CreateResearchLogPayload,
  CreateMilestonePayload,
  CreateTaskPayload,
  UpdateMilestonePayload,
  CreateTopicPayload,
  SubmitProductPayload,
  SubmitEvaluationPayload,
  ResearchTask,
  TaskColumn,
  ManagerReportDecision,
  LeaderReportDecision,
  ResearchLogFilters,
  ProjectTaskBoardResponse,
  TaskBacklogPageResponse,
  TaskProposal,
  TaskProposalReview,
  TaskProposalPageResponse,
  TaskProposalStatus,
} from '../types';
import type { CreateTaskProposalPayload } from '../api/taskApi';
import { updateTaskStatusInCache } from '../taskBoardHelpers';
import { useCurrentUser } from '../../user/hooks';

function getErrorMessage(error: unknown, fallbackKey: string) {
  const locale = getStoredLocale();
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; errors?: string[] } | undefined;
    const message = translateBackendMessage(data?.message ?? data?.errors?.[0], locale);
    return message ?? translate(fallbackKey, locale);
  }
  return translate(fallbackKey, locale);
}

function isValidId(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function shouldRetryProjectTaskQuery(failureCount: number, error: unknown) {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 403 || status === 404) return false;
    return (!status || status >= 500) && failureCount < 1;
  }
  return failureCount < 1;
}

export function useProjectTaskBoard(projectId?: number | null) {
  return useQuery<ProjectTaskBoardResponse>({
    queryKey: queryKeys.research.projectTaskBoard(projectId as number),
    queryFn: () => getProjectTaskBoard(projectId as number),
    enabled: isValidId(projectId),
    retry: shouldRetryProjectTaskQuery,
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useProjectTaskBacklog(projectId?: number | null, page = 0, size = 20) {
  const boundedPage = Math.max(0, Math.floor(page));
  const boundedSize = Math.min(100, Math.max(1, Math.floor(size)));
  return useQuery<TaskBacklogPageResponse>({
    queryKey: queryKeys.research.projectTaskBacklog(projectId as number, boundedPage, boundedSize),
    queryFn: () => getProjectTaskBacklog(projectId as number, { page: boundedPage, size: boundedSize }),
    enabled: isValidId(projectId),
    retry: shouldRetryProjectTaskQuery,
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useSubmitTaskProposal(projectId?: number | null) {
  const queryClient = useQueryClient();
  return useMutation<TaskProposal, unknown, CreateTaskProposalPayload>({
    mutationFn: submitTaskProposal,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.research.taskProposalsRoot });
      await queryClient.refetchQueries({ queryKey: queryKeys.research.taskProposalsRoot, type: 'active' });
    },
    onError: (error) => toast.error(getErrorMessage(error, 'research.toast.taskProposalSubmitFailed')),
  });
}

export function useReviewTaskProposal() {
  const queryClient = useQueryClient();
  return useMutation<TaskProposalReview, unknown, { proposalId: number; decision: 'approve' | 'reject'; reason?: string }>({
    mutationFn: ({ proposalId, decision, reason }) => decision === 'approve'
      ? approveTaskProposal(proposalId)
      : rejectTaskProposal(proposalId, { reason: reason ?? '' }),
    onSuccess: async (result) => {
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.research.taskProposalsRoot }),
      ];
      if (result.createdTask?.projectId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.projectTaskBoard(result.createdTask.projectId) }),
          queryClient.invalidateQueries({ queryKey: ['projectTaskBacklog', result.createdTask.projectId] }),
        );
      }
      if (result.createdTask?.milestoneId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.tasks(result.createdTask.milestoneId) }),
        );
      }
      if (result.createdTask?.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.groupTasks(result.createdTask.groupId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.research.myTasks(result.createdTask.groupId) }),
        );
      }
      await Promise.all(invalidations);
    },
    onError: (error) => toast.error(getErrorMessage(error, 'research.toast.taskProposalReviewFailed')),
  });
}

export function useTaskProposals(
  projectId?: number | null,
  page = 0,
  size = 20,
  status?: TaskProposalStatus,
  groupScope: ReadonlyArray<{ groupId: number; role: string }> = [],
) {
  const { data: currentUser } = useCurrentUser();
  const boundedPage = Math.max(0, Math.floor(page));
  const boundedSize = Math.min(100, Math.max(1, Math.floor(size)));
  const filters = { projectId: projectId ?? undefined, page: boundedPage, size: boundedSize, status };
  const actorScope = {
    roles: [...(currentUser?.roles ?? [])].sort(),
    groups: groupScope
      .map(({ groupId, role }) => ({ groupId, role }))
      .sort((left, right) => left.groupId - right.groupId || left.role.localeCompare(right.role)),
  };
  return useQuery<TaskProposalPageResponse>({
    queryKey: queryKeys.research.taskProposals(currentUser?.id ?? null, actorScope, filters),
    queryFn: () => getTaskProposals(filters),
    enabled: isValidId(projectId) && isValidId(currentUser?.id),
    retry: shouldRetryProjectTaskQuery,
    staleTime: 15000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchTopicsByLab(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.topics(labId as number),
    queryFn: () => getResearchTopicsByLab(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useCreateResearchTopic(labId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTopicPayload) => createResearchTopic(payload),
    onSuccess: async (_topic, payload) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.research.topics(labId ?? payload.labId) });
      toast.success(translate('research.toast.topicCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.topicCreateFailed'));
    },
  });
}

export function useGroupsByTopic(labId?: number | null, topicId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.topicGroups(labId as number, topicId as number),
    queryFn: () => getGroupsByTopic(topicId as number),
    enabled: Boolean(labId && topicId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useCreateGroup(labId?: number | null, topicId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGroupPayload) => createGroup(payload),
    onSuccess: async (_group, payload) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.topicGroups(labId ?? payload.labId, topicId ?? payload.topicId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.topics(labId ?? payload.labId) }),
      ]);
      toast.success(translate('research.toast.groupCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.groupCreateFailed'));
    },
  });
}

export function useProjectsByGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupProjects(groupId as number),
    queryFn: () => getProjectsByGroup(groupId as number),
    enabled: Boolean(groupId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchProjectsByLab(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.projects(labId as number),
    queryFn: () => getResearchProjectsByLab(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useStudentResearchProjectsByLab(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.studentProjects(labId as number),
    queryFn: () => getResearchProjectsByLab(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchProject(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.project(projectId as number),
    queryFn: () => getResearchProject(projectId as number),
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useProjectDashboardStats(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.projectStats(projectId as number),
    queryFn: () => getProjectDashboardStats(projectId as number),
    enabled: Boolean(projectId),
    retry: (failureCount, error) => {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        if (status === 403) {
          return false;
        }
        if (!status || status >= 500) {
          return failureCount < 1;
        }
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 60000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

const RESEARCH_LOG_PAGE_SIZE = 20;

export function useResearchLogs(projectId?: number | null, filters: ResearchLogFilters = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.research.logs(projectId as number, filters),
    queryFn: ({ pageParam }) => getResearchLogs(projectId as number, filters, pageParam, RESEARCH_LOG_PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === RESEARCH_LOG_PAGE_SIZE ? allPages.length : undefined,
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useGroupResearchLogs(groupId?: number | null, filters: ResearchLogFilters = {}) {
  const hasFilters = Object.values(filters).some((value) => value !== undefined && value !== null && value !== '');

  return useInfiniteQuery({
    queryKey: queryKeys.research.groupResearchLogs(groupId as number, hasFilters ? filters : undefined),
    queryFn: ({ pageParam }) => getGroupResearchLogs(groupId as number, filters, pageParam, RESEARCH_LOG_PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === RESEARCH_LOG_PAGE_SIZE ? allPages.length : undefined,
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useCreateResearchLog(projectId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateResearchLogPayload) => createResearchLog(payload),
    onSuccess: async (_log, payload) => {
      const targetProjectId = projectId ?? payload.projectId;
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.research.logs(targetProjectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(targetProjectId) }),
      ];
      if (payload.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.groupResearchLogs(payload.groupId) })
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.logCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.logCreateFailed'));
    },
  });
}

export function useEvaluationsByProject(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.evaluations(projectId as number),
    queryFn: () => getEvaluationsByProject(projectId as number),
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useEvaluationsByGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupEvaluations(groupId as number),
    queryFn: () => getGroupEvaluations(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useSubmitEvaluation(projectId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SubmitEvaluationPayload) => submitEvaluation(payload),
    onSuccess: async (_evaluation, payload) => {
      const targetProjectId = projectId ?? payload.projectId;
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.research.evaluations(targetProjectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(targetProjectId) }),
      ];
      if (payload.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.groupEvaluations(payload.groupId) })
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.evaluationSaved'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.evaluationSaveFailed'));
    },
  });
}

export function useProductsByProject(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.products(projectId as number),
    queryFn: () => getProductsByProject(projectId as number),
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useProductsByGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupProducts(groupId as number),
    queryFn: () => getGroupProducts(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useSubmitProduct(projectId?: number | null, onUploadProgress?: (percent: number) => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SubmitProductPayload) => submitProduct(payload, onUploadProgress),
    onSuccess: async (_product, payload) => {
      const targetProjectId = projectId ?? payload.projectId;
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.research.products(targetProjectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(targetProjectId) }),
      ];
      if (payload.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.groupProducts(payload.groupId) })
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.productSubmitted'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.productSubmitFailed'));
    },
  });
}

export function useResearchGroupsByProject(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groups(projectId as number),
    queryFn: () => getResearchGroupsByProject(projectId as number),
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.group(groupId as number),
    queryFn: () => getResearchGroup(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchGroupMembers(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupMembers(groupId as number),
    queryFn: () => getResearchGroupMembers(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useResearchEligibleStudents(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.eligibleStudents(labId as number),
    queryFn: () => getResearchEligibleStudents(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useMyResearchGroups(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.myGroups(labId as number),
    queryFn: () => getMyResearchGroupsByLab(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useMilestonesByProject(projectId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.milestones(projectId as number),
    queryFn: () => getMilestonesByProject(projectId as number),
    enabled: Boolean(projectId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useMilestonesByGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupMilestones(groupId as number),
    queryFn: () => getGroupMilestones(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useMyMilestonesByGroup(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.myGroupMilestones(groupId as number),
    queryFn: () => getMyGroupMilestones(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useMilestone(milestoneId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.milestone(milestoneId as number),
    queryFn: () => getMilestone(milestoneId as number),
    enabled: Boolean(milestoneId),
    staleTime: 30000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function useTasksByMilestone(milestoneId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.tasks(milestoneId as number),
    queryFn: () => getTasksByMilestone(milestoneId as number),
    enabled: Boolean(milestoneId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useReportsByMilestone(milestoneId?: number | null, mine = false) {
  return useQuery({
    queryKey: mine
      ? queryKeys.research.myMilestoneReports(milestoneId as number)
      : queryKeys.research.reports(milestoneId as number),
    queryFn: () => mine
      ? getMyReportsByMilestone(milestoneId as number)
      : getReportsByMilestone(milestoneId as number),
    enabled: Boolean(milestoneId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useReportsByTask(taskId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.taskReports(taskId as number),
    queryFn: () => getReportsByTask(taskId as number),
    enabled: Boolean(taskId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useGroupReports(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupReports(groupId as number),
    queryFn: () => getGroupReports(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useMyGroupReports(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.myGroupReports(groupId as number),
    queryFn: () => getMyGroupReports(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function usePendingManagerReports(labId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.managerReports(labId as number),
    queryFn: () => getPendingManagerReports(labId as number),
    enabled: Boolean(labId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useMyResearchTasks(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.myTasks(groupId as number),
    queryFn: () => getMyGroupTasks(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useGroupTasks(groupId?: number | null) {
  return useQuery({
    queryKey: queryKeys.research.groupTasks(groupId as number),
    queryFn: () => getGroupTasks(groupId as number),
    enabled: isValidId(groupId),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });
}

export function useReportComments(reportId: number) {
  return useQuery({
    queryKey: queryKeys.research.reportComments(reportId),
    queryFn: () => getReportComments(reportId),
    staleTime: 30000,
  });
}

export function useAddReportComment(reportId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (content: string) => addReportComment(reportId, content),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.research.reportComments(reportId) });
      toast.success(translate('research.toast.commentSent'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.commentSendFailed'));
    },
  });
}

function invalidateReviewedReport(
  queryClient: ReturnType<typeof useQueryClient>,
  reportId: number,
  milestoneId: number,
  projectId: number,
  groupId?: number | null,
  taskId?: number | null,
) {
  const invalidations = [
    queryClient.invalidateQueries({ queryKey: queryKeys.research.reports(milestoneId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.research.reportComments(reportId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.research.tasks(milestoneId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.research.milestones(projectId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.research.milestone(milestoneId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(projectId) }),
  ];
  if (groupId) {
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.groupReports(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.myGroupReports(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.groupMilestones(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.myGroupMilestones(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.groupTasks(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.myTasks(groupId) }));
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.groupEvaluations(groupId) }));
  }
  if (taskId) {
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.research.taskReports(taskId) }));
  }
  return Promise.all(invalidations);
}

export function useLeaderReviewReport(
  reportId: number,
  milestoneId: number,
  projectId: number,
  groupId?: number | null,
  taskId?: number | null,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ decision, comment }: { decision: LeaderReportDecision; comment: string }) =>
      leaderReviewReport(reportId, decision, comment),
    onSuccess: async (_report, variables) => {
      await invalidateReviewedReport(queryClient, reportId, milestoneId, projectId, groupId, taskId);
      toast.success(
        variables.decision === 'ACCEPT'
          ? translate('research.toast.reportAccepted')
          : variables.decision === 'REQUEST_REVISION'
            ? translate('research.toast.reportRevisionRequested')
            : translate('research.toast.reportRejected'),
      );
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.leaderReviewFailed'));
    },
  });
}

export function useManagerReviewReport(
  reportId: number,
  milestoneId: number,
  projectId: number,
  labId?: number | null,
  taskId?: number | null,
  groupId?: number | null,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ decision, comment }: { decision: ManagerReportDecision; comment: string }) =>
      managerReviewReport(reportId, decision, comment),
    onSuccess: async (_report, variables) => {
      await invalidateReviewedReport(queryClient, reportId, milestoneId, projectId, groupId, taskId);
      if (labId) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.research.managerReports(labId) });
      }
      toast.success(
        variables.decision === 'APPROVE'
          ? translate('research.toast.reportAccepted')
          : variables.decision === 'REQUEST_REVISION'
            ? translate('research.toast.reportRevisionRequested')
            : translate('research.toast.reportRejected'),
      );
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.managerReviewFailed'));
    },
  });
}

export function useUpdateTaskStatus(milestoneId: number, projectId?: number | null) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.research.tasks(milestoneId);

  return useMutation({
    mutationFn: ({ taskId, status }: { taskId: number; status: TaskColumn }) =>
      updateTaskStatus(taskId, status),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey });
      const previousTasks = queryClient.getQueryData<ResearchTask[]>(queryKey);

      queryClient.setQueryData<ResearchTask[]>(queryKey, (currentTasks = []) =>
        updateTaskStatusInCache(currentTasks, taskId, status),
      );

      return { previousTasks };
    },
    onError: (error, _variables, context) => {
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKey, context.previousTasks);
      }
      toast.error(getErrorMessage(error, 'research.toast.taskStatusUpdateFailed'));
    },
    onSuccess: (updatedTask) => {
      queryClient.setQueryData<ResearchTask[]>(queryKey, (currentTasks = []) =>
        currentTasks.map((task) => (task.id === updatedTask.id ? updatedTask : task)),
      );
      toast.success(translate('research.toast.taskStatusUpdated'));
    },
    onSettled: async () => {
      const invalidations = [queryClient.invalidateQueries({ queryKey })];
      if (projectId) {
        invalidations.push(
          queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(projectId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.research.projectTaskBoard(projectId) }),
          queryClient.invalidateQueries({ queryKey: ['projectTaskBacklog', projectId] }),
        );
      }
      await Promise.all(invalidations);
    },
  });
}

export function useCreateMilestone(projectId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateMilestonePayload) => createMilestone(payload),
    onSuccess: async (milestone, payload) => {
      const targetProjectId = projectId ?? payload.projectId;
      const invalidations = [
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.milestones(targetProjectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.milestone(milestone.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.project(targetProjectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.projectStats(targetProjectId),
        }),
      ];
      if (milestone.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.groupMilestones(milestone.groupId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.myGroupMilestones(milestone.groupId),
          })
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.milestoneCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.milestoneCreateFailed'));
    },
  });
}

export function useCreateTask(milestoneId: number, projectId?: number | null, groupId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTaskPayload) => createTask(milestoneId, payload),
    onSuccess: async () => {
      const invalidations = [
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.tasks(milestoneId),
        }),
      ];
      if (groupId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.groupTasks(groupId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.myTasks(groupId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.groupMilestones(groupId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.myGroupMilestones(groupId),
          })
        );
      }
      if (projectId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.projectStats(projectId),
          }),
          queryClient.invalidateQueries({ queryKey: queryKeys.research.projectTaskBoard(projectId) }),
          queryClient.invalidateQueries({ queryKey: ['projectTaskBacklog', projectId] }),
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.taskCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.taskCreateFailed'));
    },
  });
}

export function useUpdateMilestone(projectId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ milestoneId, payload }: { milestoneId: number; payload: UpdateMilestonePayload }) =>
      updateMilestone(milestoneId, payload),
    onSuccess: async (milestone, variables) => {
      const invalidations = [
        queryClient.invalidateQueries({ queryKey: queryKeys.research.milestones(projectId as number) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.milestone(variables.milestoneId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.project(projectId as number) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(projectId as number) }),
      ];
      if (milestone.groupId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.groupMilestones(milestone.groupId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.research.myGroupMilestones(milestone.groupId),
          })
        );
      }
      await Promise.all(invalidations);
      toast.success(translate('research.toast.milestoneUpdated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.milestoneUpdateFailed'));
    },
  });
}

export function useCreateResearchProject(labId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateResearchProjectPayload) => createResearchProject(payload),
    onSuccess: async (project) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.projects(labId as number),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.project(project.id),
        }),
      ]);
      toast.success(translate('research.toast.projectCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.projectCreateFailed'));
    },
  });
}

export function useUpdateResearchProject(labId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectId, payload }: { projectId: number; payload: CreateResearchProjectPayload }) =>
      updateResearchProject(projectId, payload),
    onSuccess: async (_project, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.projects(labId as number),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.project(variables.projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.research.projectStats(variables.projectId),
        }),
      ]);
      toast.success(translate('research.toast.projectUpdated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.projectUpdateFailed'));
    },
  });
}

/** Submit, approve and reject share one shape: call the workflow endpoint, then refresh the project lists. */
function useProjectWorkflowMutation<TVariables extends { projectId: number }>(
  mutationFn: (variables: TVariables) => Promise<unknown>,
  successKey: string,
  failureKey: string,
  labId?: number | null,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (_project, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projects(labId as number) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.project(variables.projectId) }),
      ]);
      toast.success(translate(successKey));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, failureKey));
    },
  });
}

export function useSubmitResearchProject(labId?: number | null) {
  return useProjectWorkflowMutation(
    ({ projectId }: { projectId: number }) => submitResearchProject(projectId),
    'research.toast.projectSubmitted',
    'research.toast.projectWorkflowFailed',
    labId,
  );
}

export function useDeleteResearchProject(labId?: number | null) {
  return useProjectWorkflowMutation(
    ({ projectId }: { projectId: number }) => deleteResearchProject(projectId),
    'research.toast.projectDeleted',
    'research.toast.projectWorkflowFailed',
    labId,
  );
}

export function useApproveResearchProject(labId?: number | null) {
  return useProjectWorkflowMutation(
    ({ projectId }: { projectId: number }) => approveResearchProject(projectId),
    'research.toast.projectApproved',
    'research.toast.projectWorkflowFailed',
    labId,
  );
}

export function useRejectResearchProject(labId?: number | null) {
  return useProjectWorkflowMutation(
    ({ projectId, reason }: { projectId: number; reason: string }) => rejectResearchProject(projectId, reason),
    'research.toast.projectRejected',
    'research.toast.projectWorkflowFailed',
    labId,
  );
}

export function useCreateResearchGroup(projectId?: number | null, labId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateResearchGroupPayload) => createResearchGroup(payload),
    onSuccess: async (group, payload) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.research.groups(projectId ?? payload.projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.group(group.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.project(projectId ?? payload.projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(projectId ?? payload.projectId) }),
        labId
          ? queryClient.invalidateQueries({ queryKey: queryKeys.research.projects(labId) })
          : Promise.resolve(),
        labId
          ? queryClient.invalidateQueries({ queryKey: queryKeys.research.myGroups(labId) })
          : Promise.resolve(),
      ]);
      toast.success(translate('research.toast.groupCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.groupCreateFailed'));
    },
  });
}

export function useUpdateResearchGroup(projectId?: number | null, labId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ groupId, payload }: { groupId: number; payload: UpdateResearchGroupPayload }) =>
      updateResearchGroup(groupId, payload),
    onSuccess: async (_group, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.research.groups(projectId as number) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.group(variables.groupId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.project(projectId as number) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.research.projectStats(projectId as number) }),
        labId
          ? queryClient.invalidateQueries({ queryKey: queryKeys.research.projects(labId) })
          : Promise.resolve(),
        labId
          ? queryClient.invalidateQueries({ queryKey: queryKeys.research.myGroups(labId) })
          : Promise.resolve(),
      ]);
      toast.success(translate('research.toast.groupUpdated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.groupUpdateFailed'));
    },
  });
}

export function useCreateProject(
  groupId?: number | null,
  labId?: number | null,
  topicId?: number | null,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateProjectPayload) => createProject(payload),
    onSuccess: async (_project, payload) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.research.groupProjects(groupId ?? payload.groupId) }),
        labId && topicId
          ? queryClient.invalidateQueries({ queryKey: queryKeys.research.topicGroups(labId, topicId) })
          : Promise.resolve(),
      ]);
      toast.success(translate('research.toast.projectCreated'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, 'research.toast.projectCreateFailed'));
    },
  });
}
