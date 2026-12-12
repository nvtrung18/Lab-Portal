import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { toast } from '../../../shared/components';
import { translate, translateBackendMessage } from '../../../shared/i18n';
import { USER_ME_QUERY_KEY } from '../../user/hooks';
import {
  addFacilityManager,
  assignLabHead,
  assignProjectApprover,
  getFacilityManagers,
  getRootUsers,
  grantAdmin,
  grantProjectLead,
  removeFacilityManager,
  revokeAdmin,
  revokeProjectLead,
  rootAssignProjectApprover,
  rootRemoveFacilityManager,
  rootRevokeProjectLead,
  rootVacateLabHead,
  rootVacateProjectApprover,
} from '../api/governance.api';
import { ADMIN_USERS_QUERY_KEY } from './useAdminUsers';

const ROOT_USERS_QUERY_KEY = ['rootUsers'] as const;
const FACILITY_MANAGERS_QUERY_KEY = ['facilityManagers'] as const;

export function useRootUsers() {
  return useQuery({ queryKey: ROOT_USERS_QUERY_KEY, queryFn: getRootUsers, staleTime: 30 * 1000 });
}

export function useFacilityManagers() {
  return useQuery({ queryKey: FACILITY_MANAGERS_QUERY_KEY, queryFn: getFacilityManagers, staleTime: 30 * 1000 });
}

/** One mutation shape for every role change: refresh the user lists and show the translated server message. */
function useRoleMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<unknown>, successKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      toast.success(translate(successKey));
      void queryClient.invalidateQueries({ queryKey: ROOT_USERS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: FACILITY_MANAGERS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: USER_ME_QUERY_KEY });
    },
    onError: (error: { response?: { data?: { message?: string } } }) => {
      toast.error(translateBackendMessage(error?.response?.data?.message) ?? translate('governance.failed'));
    },
  });
}

export function useGrantAdmin() {
  return useRoleMutation((userId: number) => grantAdmin(userId), 'governance.adminGranted');
}

export function useRevokeAdmin() {
  return useRoleMutation(
    (variables: { userId: number; successorUserId: number | null; newLabHeadUserId?: number | null }) =>
      revokeAdmin(variables.userId, variables.successorUserId, variables.newLabHeadUserId),
    'governance.adminRevoked',
  );
}

export function useAssignLabHead() {
  return useRoleMutation((userId: number) => assignLabHead(userId), 'governance.labHeadAssigned');
}

export function useAssignProjectApprover() {
  return useRoleMutation((userId: number) => assignProjectApprover(userId), 'governance.projectApproverAssigned');
}

export function useGrantProjectLead() {
  return useRoleMutation((userId: number) => grantProjectLead(userId), 'governance.projectLeadGranted');
}

export function useRevokeProjectLead() {
  return useRoleMutation(
    (variables: { userId: number; successorUserId: number | null }) =>
      revokeProjectLead(variables.userId, variables.successorUserId),
    'governance.projectLeadRevoked',
  );
}

export function useRootAssignProjectApprover() {
  return useRoleMutation((userId: number) => rootAssignProjectApprover(userId), 'governance.projectApproverAssigned');
}

export function useRootRevokeProjectLead() {
  return useRoleMutation(
    (variables: { userId: number; successorUserId: number | null }) =>
      rootRevokeProjectLead(variables.userId, variables.successorUserId),
    'governance.projectLeadRevoked',
  );
}

export function useRootVacateLabHead() {
  return useRoleMutation((userId: number) => rootVacateLabHead(userId), 'governance.labHeadRemoved');
}

export function useRootVacateProjectApprover() {
  return useRoleMutation((userId: number) => rootVacateProjectApprover(userId), 'governance.projectApproverRemoved');
}

export function useRootRemoveFacilityManager() {
  return useRoleMutation((userId: number) => rootRemoveFacilityManager(userId), 'governance.facilityManagerRemoved');
}

export function useAddFacilityManager() {
  return useRoleMutation((userId: number) => addFacilityManager(userId), 'governance.facilityManagerAdded');
}

export function useRemoveFacilityManager() {
  return useRoleMutation((userId: number) => removeFacilityManager(userId), 'governance.facilityManagerRemoved');
}
