export type NotificationEventType =
  | 'TASK_ASSIGNED'
  | 'TASK_STATUS_CHANGED'
  | 'REPORT_SUBMITTED'
  | 'REPORT_REVIEWED'
  | 'REPORT_REPLACED'
  | 'REPORT_AWAITING_FINAL_REVIEW'
  | 'PROPOSAL_SUBMITTED'
  | 'PROPOSAL_APPROVED'
  | 'PROPOSAL_REJECTED'
  | 'AI_ACTION_STATUS_CHANGED'
  | 'FACE_CHECKIN_SUCCEEDED'
  | 'FACE_CHECKIN_FAILED'
  | 'BOOKING_REQUESTED'
  | 'BOOKING_APPROVED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_SESSION_COMPLETED'
  | 'BOOKING_NO_SHOW'
  | 'BOOKING_CHECKED_IN'
  | 'CLEANING_TASK_ASSIGNED'
  | 'CLEANING_ASSIGNMENT_REMOVED'
  | 'CLEANING_UNASSIGNED'
  | 'CLEANING_TASK_COMPLETED'
  | 'CLEANING_TASK_CANCELLED'
  | 'BOOKING_NO_SHOW_REPORTED'
  | 'PENALTY_CREATED'
  | 'QR_CHECKIN_REQUESTED'
  | 'QR_CHECKIN_REVIEWED'
  | 'APPLICATION_SUBMITTED'
  | 'APPLICATION_REVIEWED'
  | 'PROJECT_SUBMITTED'
  | 'PROJECT_REVIEWED'
  | 'ROLE_CHANGED';

export type NotificationTargetModule =
  | 'TASK' | 'REPORT' | 'PROPOSAL' | 'AI' | 'FACE' | 'BOOKING' | 'CLEANING' | 'PROJECT' | 'APPLICATION' | 'ACCOUNT';

export type RealtimeEventType = 'CONNECTED' | 'NOTIFICATION_CREATED';

export interface RealtimeEvent {
  eventId: string;
  type: RealtimeEventType;
  notificationEventType: NotificationEventType | null;
  title: string | null;
  message: string | null;
  targetModule: NotificationTargetModule | null;
  targetId: number | null;
  occurredAt: string;
}

export interface NotificationItem {
  id: number;
  eventType: NotificationEventType;
  title: string;
  message: string;
  targetModule: NotificationTargetModule;
  targetId: number | null;
  assistantKey: 'ADMIN_ASSISTANT' | 'LAB_ASSISTANT' | 'RESEARCH_ASSISTANT' | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  unreadCount: number;
}
