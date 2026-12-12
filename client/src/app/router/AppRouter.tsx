import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import {
  AdminDashboardPage,
  AdminProjectsPage,
  AdminSettingsPage,
  AdminUsersPage,
  AdminAuditLogPage,
} from '../../modules/admin/pages';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyRegisterPage,
} from '../../modules/auth/pages';
import { LabSlotsPage, MyBookingsPage, SlotDetailPage } from '../../modules/booking/pages';
import {
  ApplicationListPage,
  CleaningPage,
  LabListPage,
  LabOverviewPage,
} from '../../modules/lab/pages';
import { ManagerComplaintsPage, PenaltyPage } from '../../modules/penalty/pages';
import { NotificationsPage } from '../../modules/notification/pages';
import { KnowledgePage } from '../../modules/knowledge/pages';
import { OperationalLogsPage } from '../../modules/operations/pages';
import { OtherPage, ProfilePage, ProjectLeadDashboardPage, SeniorManagerDashboardPage, StudentDashboardPage } from '../../modules/user/pages';
import { AdminLayout, AuthLayout, MainLayout } from '../../layouts';
import { getStoredUser } from '../../shared/api';
import { ForbiddenPage, LoadingState, NotFoundPage } from '../../shared/components';
import {
  ADMIN,
  FACILITY_MANAGER,
  LAB_HEAD,
  LAB_MANAGER,
  PROJECT_APPROVER,
  PROJECT_LEAD,
  ROOT,
  STUDENT,
} from '../../shared/constants/roles';
import { getPermissions } from '../../shared/auth/permissions';
import { useI18n } from '../../shared/i18n';
import { ActiveMembershipRoute } from './ActiveMembershipRoute';
import { ProtectedRoute } from './ProtectedRoute';

const AssistantPage = lazy(() => import('../../modules/assistant/pages/AssistantPage')
  .then((module) => ({ default: module.AssistantPage })));
const RootPage = lazy(() => import('../../modules/admin/pages/RootPage')
  .then((module) => ({ default: module.RootPage })));
const AdminWebsitePage = lazy(() => import('../../modules/website/pages/AdminWebsitePage')
  .then((module) => ({ default: module.AdminWebsitePage })));
const PublicWebsitePage = lazy(() => import('../../modules/website/pages/PublicWebsitePage')
  .then((module) => ({ default: module.PublicWebsitePage })));
const CheckInPage = lazy(() => import('../../modules/booking/pages/CheckInPage')
  .then((module) => ({ default: module.CheckInPage })));
const ResearchPage = lazy(() => import('../../modules/research/pages/ResearchPage')
  .then((module) => ({ default: module.ResearchPage })));
const MyProjectsPage = lazy(() => import('../../modules/research/pages/MyProjectsPage')
  .then((module) => ({ default: module.MyProjectsPage })));
const ProjectReviewPage = lazy(() => import('../../modules/research/pages/ProjectReviewPage')
  .then((module) => ({ default: module.ProjectReviewPage })));
const ResearchProjectDetailPage = lazy(() => import('../../modules/research/pages/ResearchProjectDetailPage')
  .then((module) => ({ default: module.ResearchProjectDetailPage })));
const ResearchGroupDetailPage = lazy(() => import('../../modules/research/pages/ResearchGroupDetailPage')
  .then((module) => ({ default: module.ResearchGroupDetailPage })));

function DeferredPage({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return <Suspense fallback={<LoadingState className="m-4">{t('common.openingScreen')}</LoadingState>}>{children}</Suspense>;
}

export function AppRouter() {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/register/verify" element={<VerifyRegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />

      <Route element={<ProtectedRoute allowedRoles={[ROOT]} />}>
        <Route path="/root" element={<DeferredPage><RootPage /></DeferredPage>} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={[ADMIN, LAB_HEAD]} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="website" element={<DeferredPage><AdminWebsitePage /></DeferredPage>} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="projects" element={<AdminProjectsPage />} />
          <Route path="labs" element={<Navigate to="/admin/projects" replace />} />
          <Route path="system-config" element={<AdminSettingsPage />} />
          <Route path="settings" element={<Navigate to="/admin/system-config" replace />} />
          <Route path="audit-logs" element={<AdminAuditLogPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="assistant" element={<DeferredPage><AssistantPage /></DeferredPage>} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="face-profile" element={<Navigate to="/admin/profile" replace />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="operational-logs" element={<OperationalLogsPage />} />
          {/* Facility work, the same pages the Facility Manager uses under /app. */}
          <Route path="lab-slots" element={<LabSlotsPage />} />
          <Route path="lab-slots/:slotId" element={<SlotDetailPage />} />
          <Route path="checkin-scan" element={<DeferredPage><CheckInPage /></DeferredPage>} />
          <Route path="cleaning" element={<CleaningPage />} />
          <Route path="complaints" element={<ManagerComplaintsPage />} />
          {/* Projects the admin leads, the same pages a Project Manager uses under /app/my-projects. */}
          <Route path="my-projects" element={<DeferredPage><MyProjectsPage /></DeferredPage>} />
          <Route path="my-projects/:projectId" element={<DeferredPage><ResearchProjectDetailPage /></DeferredPage>} />
          <Route path="my-projects/:projectId/groups/:groupId" element={<DeferredPage><ResearchGroupDetailPage /></DeferredPage>} />
          <Route element={<ProtectedRoute allowedRoles={[LAB_HEAD]} />}>
            <Route path="review-projects" element={<DeferredPage><ProjectReviewPage /></DeferredPage>} />
          </Route>
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={[STUDENT, LAB_MANAGER, FACILITY_MANAGER, PROJECT_LEAD, PROJECT_APPROVER]} />}>
        <Route element={<ActiveMembershipRoute allowLabManager />}>
          <Route path="/app" element={<MainLayout />}>
            <Route index element={<AppIndexRedirect />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="assistant" element={<DeferredPage><AssistantPage /></DeferredPage>} />
            <Route path="knowledge" element={<KnowledgePage />} />
            <Route path="face-profile" element={<Navigate to="/app/profile" replace />} />
            <Route element={<ProtectedRoute allowedRoles={[PROJECT_APPROVER, PROJECT_LEAD]} />}>
              <Route path="overview" element={<OverviewEntry />} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={[PROJECT_APPROVER, PROJECT_LEAD]} />}>
              <Route path="my-projects" element={<DeferredPage><MyProjectsPage /></DeferredPage>} />
              <Route path="my-projects/:projectId" element={<DeferredPage><ResearchProjectDetailPage /></DeferredPage>} />
              <Route path="my-projects/:projectId/groups/:groupId" element={<DeferredPage><ResearchGroupDetailPage /></DeferredPage>} />
            </Route>
            <Route path="research" element={<DeferredPage><ResearchPage /></DeferredPage>} />
            <Route path="research/projects/:projectId" element={<DeferredPage><ResearchProjectDetailPage /></DeferredPage>} />
            <Route path="research/projects/:projectId/groups/:groupId" element={<DeferredPage><ResearchGroupDetailPage /></DeferredPage>} />

            <Route element={<ProtectedRoute allowedRoles={[STUDENT]} />}>
              <Route path="dashboard" element={<StudentDashboardPage />} />
              <Route path="labs" element={<LabListPage />} />
              <Route path="my-bookings" element={<MyBookingsPage />} />
              <Route path="penalties" element={<PenaltyPage />} />
              <Route path="other" element={<OtherPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={[PROJECT_LEAD, PROJECT_APPROVER, LAB_MANAGER]} />}>
              <Route path="applications" element={<ApplicationsEntry />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={[LAB_MANAGER, FACILITY_MANAGER, PROJECT_APPROVER]} />}>
              <Route path="lab-overview" element={<LabOverviewEntry />} />
              <Route path="lab-info" element={<Navigate to="/app/lab-overview" replace />} />
              <Route path="lab-slots" element={<LabSlotsPage />} />
              <Route path="lab-slots/:slotId" element={<SlotDetailPage />} />
              <Route path="lab-bookings" element={<Navigate to="/app/lab-slots" replace />} />
              <Route path="lab-bokings" element={<Navigate to="/app/lab-slots" replace />} />
              <Route path="checkin-scan" element={<DeferredPage><CheckInPage /></DeferredPage>} />
              <Route path="cleaning" element={<CleaningPage />} />
              <Route path="complaints" element={<ManagerComplaintsPage />} />
              <Route path="operational-logs" element={<OperationalLogsPage />} />
            </Route>
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/vi" replace />} />
      <Route path="/:publicLocale" element={<DeferredPage><PublicWebsitePage /></DeferredPage>} />
      <Route path="/:publicLocale/:pageSlug" element={<DeferredPage><PublicWebsitePage /></DeferredPage>} />
      <Route path="/:publicLocale/:pageSlug/:recordId" element={<DeferredPage><PublicWebsitePage /></DeferredPage>} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}

/** Both manager tiers read applications inside "My projects"; others keep the standalone page. */
function ApplicationsEntry() {
  const permissions = getPermissions(getStoredUser());
  if (permissions.isProjectApprover || permissions.hasProjectRole) return <Navigate to="/app/my-projects?tab=applications" replace />;
  return <ApplicationListPage />;
}

/** Each manager tier has its own overview behind the same address. */
function OverviewEntry() {
  const permissions = getPermissions(getStoredUser());
  return permissions.isProjectApprover ? <SeniorManagerDashboardPage /> : <ProjectLeadDashboardPage />;
}

/** The Senior Manager and a Project Manager who is also a Facility Manager see the facility figures on their own overview. */
function LabOverviewEntry() {
  const permissions = getPermissions(getStoredUser());
  if (permissions.isProjectApprover || permissions.hasProjectRole) return <Navigate to="/app/overview" replace />;
  return <LabOverviewPage />;
}

function AppIndexRedirect() {
  const permissions = getPermissions(getStoredUser());
  if (permissions.isProjectApprover) return <Navigate to="/app/overview" replace />;
  if (permissions.hasProjectRole) return <Navigate to="/app/overview" replace />;
  if (permissions.isFacilityManager) return <Navigate to="/app/lab-overview" replace />;
  return <Navigate to="/app/dashboard" replace />;
}
