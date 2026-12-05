import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { getStoredUser, queryKeys, setStoredUser } from '../../../shared/api';
import { toast } from '../../../shared/components';
import { getStoredLocale, translate } from '../../../shared/i18n';
import { getProfile } from '../../user/api';
import { USER_ME_QUERY_KEY } from '../../user/hooks';
import { streamRealtimeEvents } from '../api';
import type { NotificationEventType, RealtimeEvent } from '../types';

const RECONNECT_DELAY_MS = 3000;

/** Steps of a project or an application, and changes of roles, move work between people. */
const PROJECT_EVENTS = new Set<NotificationEventType>([
  'APPLICATION_SUBMITTED',
  'APPLICATION_REVIEWED',
  'PROJECT_SUBMITTED',
  'PROJECT_REVIEWED',
  'ROLE_CHANGED',
]);

function normalizeRole(role: string) {
  return role.replace(/^ROLE_/, '');
}

export function useRealtimeEvents(enabled: boolean) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    // Roles were granted or taken away: reload who the user is, so the menu and the data follow without a
    // sign-in. Someone who lost a role leaves the screens of that role for the overview of what they still are.
    const reloadAfterRoleChange = async () => {
      try {
        const fresh = await queryClient.fetchQuery({ queryKey: USER_ME_QUERY_KEY, queryFn: getProfile, staleTime: 0 });
        const stored = getStoredUser();
        if (!stored) return;
        const after = fresh.roles.map(normalizeRole);
        const lostRole = stored.roles.map(normalizeRole).some((role) => !after.includes(role));
        setStoredUser({ ...stored, roles: after, member: fresh.member ?? stored.member });
        if (lostRole) navigate('/app', { replace: true });
      } catch {
        // The next navigation asks the server again (ProtectedRoute).
      }
    };

    const handleEvent = (event: RealtimeEvent) => {
      if (event.type !== 'NOTIFICATION_CREATED' || !event.notificationEventType) return;

      if (PROJECT_EVENTS.has(event.notificationEventType)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.applications.all });
        void queryClient.invalidateQueries({ queryKey: ['researchProjects'] });
        void queryClient.invalidateQueries({ queryKey: ['researchProject'] });
        void queryClient.invalidateQueries({ queryKey: ['studentResearchProjects'] });
        void queryClient.invalidateQueries({ queryKey: ['myResearchGroups'] });
        void queryClient.invalidateQueries({ queryKey: ['projectStats'] });
        void queryClient.invalidateQueries({ queryKey: ['adminProjects'] });
        void queryClient.invalidateQueries({ queryKey: ['facilityManagers'] });
        void queryClient.invalidateQueries({ queryKey: ['rootUsers'] });
        if (event.notificationEventType === 'ROLE_CHANGED') void reloadAfterRoleChange();
      }

      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
      if (event.title && event.message) {
        if (event.notificationEventType === 'CLEANING_TASK_ASSIGNED') {
          toast.info(translate('notifications.cleaningAssignedMessage', getStoredLocale()),
            translate('notifications.cleaningAssignedTitle', getStoredLocale()));
        } else {
          toast.info(event.message, event.title);
        }
      }

      if (
        event.notificationEventType === 'CLEANING_TASK_ASSIGNED' ||
        event.notificationEventType === 'CLEANING_TASK_CANCELLED' ||
        event.notificationEventType === 'CLEANING_ASSIGNMENT_REMOVED'
      ) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.cleaning.mine });
      }
      // Facility managers watching the cleaning board see the change without reloading.
      if (
        event.notificationEventType === 'CLEANING_UNASSIGNED' ||
        event.notificationEventType === 'CLEANING_TASK_COMPLETED' ||
        event.notificationEventType === 'CLEANING_ASSIGNMENT_REMOVED'
      ) {
        void queryClient.invalidateQueries({ queryKey: ['cleaningOverview'] });
      }

      if (
        event.notificationEventType === 'REPORT_SUBMITTED' ||
        event.notificationEventType === 'REPORT_REPLACED' ||
        event.notificationEventType === 'REPORT_REVIEWED' ||
        event.notificationEventType === 'REPORT_AWAITING_FINAL_REVIEW'
      ) {
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
        void queryClient.invalidateQueries({ queryKey: ['groupReports'] });
        void queryClient.invalidateQueries({ queryKey: ['myGroupReports'] });
        void queryClient.invalidateQueries({ queryKey: ['managerReports'] });
      }

      if (event.notificationEventType === 'BOOKING_NO_SHOW_REPORTED') {
        void queryClient.invalidateQueries({ queryKey: ['slotBookings'] });
        void queryClient.invalidateQueries({ queryKey: ['labSlots'] });
      }

      if (
        event.notificationEventType === 'BOOKING_REQUESTED' ||
        event.notificationEventType === 'BOOKING_CANCELLED'
      ) {
        void queryClient.invalidateQueries({ queryKey: ['slotBookings'] });
        void queryClient.invalidateQueries({ queryKey: ['labSlots'] });
        void queryClient.invalidateQueries({ queryKey: ['labDashboardStats'] });
      }
      if (
        event.notificationEventType === 'BOOKING_APPROVED' ||
        event.notificationEventType === 'BOOKING_REJECTED' ||
        event.notificationEventType === 'BOOKING_CANCELLED' ||
        event.notificationEventType === 'BOOKING_SESSION_COMPLETED' ||
        event.notificationEventType === 'BOOKING_NO_SHOW' ||
        event.notificationEventType === 'BOOKING_CHECKED_IN' ||
        event.notificationEventType === 'PENALTY_CREATED'
      ) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.mine });
        void queryClient.invalidateQueries({ queryKey: ['labSlots'] });
      }

      if (event.notificationEventType === 'QR_CHECKIN_REQUESTED') {
        void queryClient.invalidateQueries({ queryKey: ['pendingCheckinQrRequests'] });
      }
      if (event.notificationEventType === 'QR_CHECKIN_REVIEWED') {
        void queryClient.invalidateQueries({ queryKey: ['checkinQrHistory'] });
        if (event.targetId !== null) {
          void queryClient.invalidateQueries({ queryKey: ['checkinQrRequest', event.targetId] });
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.mine });
      }
      if (
        event.notificationEventType === 'FACE_CHECKIN_SUCCEEDED' ||
        event.notificationEventType === 'FACE_CHECKIN_FAILED'
      ) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.mine });
        void queryClient.invalidateQueries({ queryKey: queryKeys.face.checkinCandidates });
        void queryClient.invalidateQueries({ queryKey: ['operationalLogs'] });
      }
    };

    const connect = async () => {
      try {
        await streamRealtimeEvents(controller.signal, handleEvent);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn('Realtime event stream disconnected.', error);
      }
      if (!controller.signal.aborted) {
        reconnectTimer = setTimeout(() => void connect(), RECONNECT_DELAY_MS);
      }
    };

    void connect();
    return () => {
      controller.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [enabled, navigate, queryClient]);
}
