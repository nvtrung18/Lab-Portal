import { useMutation, useQueryClient } from '@tanstack/react-query';

import { toast } from '../../../shared/components';
import { translate } from '../../../shared/i18n';
import { APPLICATIONS_QUERY_KEY } from '../../application/hooks';
import { applyToProject } from '../../application/api';
import { USER_ME_QUERY_KEY } from '../../user/hooks';

interface ApplyProjectVariables {
  projectId: number;
  cvUrl?: string;
  cvFile?: File | null;
}

/** Guest applies to join a project (the Project Manager reviews the application). */
export function useApplyLab() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectId, cvUrl, cvFile }: ApplyProjectVariables) =>
      applyToProject(projectId, { cvUrl, cvFile }),
    onSuccess: () => {
      toast.success(translate('application.toast.submitted'));
      void queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: USER_ME_QUERY_KEY });
    },
    onError: () => {
      toast.error(translate('application.toast.submitFailed'));
    },
  });
}
