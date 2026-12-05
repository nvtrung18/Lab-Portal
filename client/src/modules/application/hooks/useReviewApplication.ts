import { useMutation, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '../../../shared/api';
import { toast } from '../../../shared/components';
import { translate } from '../../../shared/i18n';
import { USER_ME_QUERY_KEY } from '../../user/hooks';
import { reviewApplication, type ApplicationStatus } from '../api';

interface ReviewApplicationVariables {
  appId: number;
  status: Extract<ApplicationStatus, 'APPROVED' | 'REJECTED'>;
  rejectionReason?: string;
}

export function useReviewApplication() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ appId, status, rejectionReason }: ReviewApplicationVariables) =>
      reviewApplication(appId, status, rejectionReason),
    onSuccess: (application) => {
      toast.success(translate('application.toast.reviewed'));
      void queryClient.invalidateQueries({ queryKey: queryKeys.applications.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.applications.user(application.userId) });
      void queryClient.invalidateQueries({ queryKey: USER_ME_QUERY_KEY });
    },
    onError: () => {
      toast.error(translate('application.toast.reviewFailed'));
    },
  });
}
