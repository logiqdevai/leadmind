import type { ReactNode } from "react";
import { Suspense, lazy } from "react";
import { Routes as ReactRoutes, Route, Navigate, useParams } from "react-router-dom";
import { FilterDetailTabIds, ListDetailTabIds, Routes } from "@/routes/routes";
import ProtectedRoute from "@/routes/protected-route";
import { Permissions } from "@/config/permissions";
import { RouteFallbackSkeleton } from "./components/route-fallback-skeleton";

const LandingPage = lazy(() => import("@/pages/landing"));
const AuthLayout = lazy(() => import("@/pages/auth/layout"));
const SignIn = lazy(() => import("@/pages/auth/pages/sign-in"));
const SignUp = lazy(() => import("@/pages/auth/pages/sign-up"));

const DashboardLayout = lazy(() => import("@/pages/dashboard/layout"));
const DashboardHome = lazy(() => import("@/pages/dashboard"));
const LeadsDirectoryPage = lazy(() => import("@/pages/dashboard/pages/leads-directory"));
const LeadDirectoryDetailPage = lazy(() => import("@/pages/dashboard/pages/leads-directory/pages/detail"));
const LeadsPage = lazy(() => import("@/pages/dashboard/pages/leads"));
const ContactsPage = lazy(() => import("@/pages/dashboard/pages/contacts"));
const ContactDetailPage = lazy(() => import("@/pages/dashboard/pages/contacts/pages/detail"));
const ListsPage = lazy(() => import("@/pages/dashboard/pages/lists"));
const ListDetailPage = lazy(() => import("@/pages/dashboard/pages/lists/pages/detail"));
const RemindersPage = lazy(() => import("@/pages/dashboard/pages/reminders"));
const NotificationsPage = lazy(() => import("@/pages/dashboard/pages/notifications"));
const JobsPage = lazy(() => import("@/pages/dashboard/pages/jobs"));
const BatchJobsPage = lazy(() => import("@/pages/dashboard/pages/batch-jobs"));
const GoalsPage = lazy(() => import("@/pages/dashboard/pages/goals"));
const FormsPage = lazy(() => import("@/pages/dashboard/pages/forms"));
const FormDetailPage = lazy(() => import("@/pages/dashboard/pages/forms/pages/detail"));
const SenderProfilesPage = lazy(() => import("@/pages/dashboard/pages/sender-profiles"));
const IntegrationsPage = lazy(() => import("@/pages/dashboard/pages/integrations"));
const AnalyticsPage = lazy(() => import("@/pages/dashboard/pages/analytics"));
const CampaignsPage = lazy(() => import("@/pages/dashboard/pages/campaigns"));
const NewCampaignPage = lazy(() => import("@/pages/dashboard/pages/campaigns/pages/new"));
const EditCampaignPage = lazy(() => import("@/pages/dashboard/pages/campaigns/pages/edit"));
const CampaignDetailPage = lazy(() => import("@/pages/dashboard/pages/campaigns/pages/detail"));
const SendHistoryPage = lazy(() => import("@/pages/dashboard/pages/send-history"));
const CallsPage = lazy(() => import("@/pages/dashboard/pages/calls"));
const CallScriptsPage = lazy(() => import("@/pages/dashboard/pages/call-scripts"));
const MailTesterPage = lazy(() => import("@/pages/dashboard/pages/mail-tester"));
const DeliverabilityMonitorPage = lazy(() => import("@/pages/dashboard/pages/deliverability-monitor"));
const MxToolboxPage = lazy(() => import("@/pages/dashboard/pages/mxtoolbox"));
const MessageTemplatesPage = lazy(() => import("@/pages/dashboard/pages/message-templates"));
const SequencesPage = lazy(() => import("@/pages/dashboard/pages/sequences"));
const NewSequencePage = lazy(() => import("@/pages/dashboard/pages/sequences/pages/new"));
const EditSequencePage = lazy(() => import("@/pages/dashboard/pages/sequences/pages/edit"));
const SettingsUsagePage = lazy(() => import("@/pages/dashboard/pages/settings/usage"));
const SettingsOrganisationPage = lazy(() => import("@/pages/dashboard/pages/settings/organisation"));
const SettingsActivityPage = lazy(() => import("@/pages/dashboard/pages/settings/activity"));
const SettingsApiKeysPage = lazy(() => import("@/pages/dashboard/pages/settings/api-keys"));
const SettingsConnectedAppsPage = lazy(() => import("@/pages/dashboard/pages/settings/connected-apps"));
const SettingsAccountPage = lazy(() => import("@/pages/dashboard/pages/settings/account"));
const InviteAcceptPage = lazy(() => import("@/pages/auth/pages/invite"));
const OAuthAuthorizePage = lazy(() => import("@/pages/oauth/authorize"));
const UnsubscribePage = lazy(() => import("@/pages/unsubscribe"));
const UnsubscribeLayout = lazy(() => import("@/pages/unsubscribe/layout"));
const DownloadPage = lazy(() => import("@/pages/download"));
const DownloadLayout = lazy(() => import("@/pages/download/layout"));
const CalendarPage = lazy(() => import("@/pages/dashboard/pages/calendar"));
const BookingPagesPage = lazy(() => import("@/pages/dashboard/pages/booking-pages"));
const BookingPageDetailPage = lazy(() => import("@/pages/dashboard/pages/booking-pages/pages/detail"));
const AvailabilityPage = lazy(() => import("@/pages/dashboard/pages/availability"));
const CalendarIntegrationsPage = lazy(() => import("@/pages/dashboard/pages/calendar-integrations"));
const PublicBookingLayout = lazy(() => import("@/pages/booking/layout"));
const PublicBookingPage = lazy(() => import("@/pages/booking"));
const ManageBookingPage = lazy(() => import("@/pages/booking/pages/manage"));

const DashboardFiltersLayout = lazy(() => import("@/pages/dashboard/pages/filters/layout"));
const FiltersPage = lazy(() => import("@/pages/dashboard/pages/filters"));
const NewFilterPage = lazy(() => import("@/pages/dashboard/pages/filters/pages/new"));
const FilterDetailPage = lazy(() => import("@/pages/dashboard/pages/filters/pages/detail"));
const ScoringInstructionsPage = lazy(() => import("@/pages/dashboard/pages/filters/pages/scoring-instructions"));

const AdminControlsPage = lazy(() => import("@/pages/dashboard/pages/admin"));
const AdminSystemStatusPage = lazy(() => import("@/pages/dashboard/pages/admin/system-status"));

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteFallbackSkeleton />}>{children}</Suspense>;
}

function NavigateToFilterTab({ tab }: { tab: (typeof FilterDetailTabIds)[keyof typeof FilterDetailTabIds] }) {
  const { uuid } = useParams<{ uuid: string }>();
  if (!uuid) {
    return <Navigate to={Routes.dashboard.filters} replace />;
  }
  const sp = new URLSearchParams();
  sp.set(Routes.dashboard.filters_detail_tab_query, tab);
  return <Navigate to={{ pathname: Routes.dashboard.filters_detail.replace(":uuid", uuid), search: sp.toString() }} replace />;
}

function NavigateToListTab({ tab }: { tab: (typeof ListDetailTabIds)[keyof typeof ListDetailTabIds] }) {
  const { uuid } = useParams<{ uuid: string }>();
  if (!uuid) {
    return <Navigate to={Routes.dashboard.lists} replace />;
  }
  const sp = new URLSearchParams();
  sp.set(Routes.dashboard.lists_detail_tab_query, tab);
  return <Navigate to={{ pathname: Routes.dashboard.lists_detail.replace(":uuid", uuid), search: sp.toString() }} replace />;
}

export default function AppRoutes() {
  return (
    <ReactRoutes>
      {/* Auth routes */}
      <Route
        path="/auth"
        element={
          <ProtectedRoute loggedIn={false}>
            <Lazy>
              <AuthLayout />
            </Lazy>
          </ProtectedRoute>
        }
      >
        <Route
          path="sign-up"
          element={
            <Lazy>
              <SignUp />
            </Lazy>
          }
        />
        <Route
          path="sign-in"
          element={
            <Lazy>
              <SignIn />
            </Lazy>
          }
        />
        <Route index element={<Navigate to={Routes.auth.sign_in} replace />} />
      </Route>

      <Route
        path="/auth/invite/:token"
        element={
          <Lazy>
            <AuthLayout />
          </Lazy>
        }
      >
        <Route
          index
          element={
            <Lazy>
              <InviteAcceptPage />
            </Lazy>
          }
        />
      </Route>

      {/* OAuth connector login/consent - reachable whether or not the user is
          already logged in (see AuthLayout), unlike ProtectedRoute-gated /auth/*. */}
      <Route
        path="/oauth/authorize/:uid"
        element={
          <Lazy>
            <AuthLayout />
          </Lazy>
        }
      >
        <Route
          index
          element={
            <Lazy>
              <OAuthAuthorizePage />
            </Lazy>
          }
        />
      </Route>

      {/* Dashboard routes */}
      <Route
        path="/dashboard/*"
        element={
          <ProtectedRoute loggedIn={true}>
            <Lazy>
              <DashboardLayout />
            </Lazy>
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            <Lazy>
              <DashboardHome />
            </Lazy>
          }
        />
        <Route
          path="leads-directory"
          element={
            <Lazy>
              <LeadsDirectoryPage />
            </Lazy>
          }
        />
        <Route
          path="leads-directory/:uuid"
          element={
            <Lazy>
              <LeadDirectoryDetailPage />
            </Lazy>
          }
        />
        <Route
          path="leads"
          element={
            <Lazy>
              <LeadsPage />
            </Lazy>
          }
        />
        <Route
          path="contacts"
          element={
            <Lazy>
              <ContactsPage />
            </Lazy>
          }
        />
        <Route
          path="contacts/:uuid"
          element={
            <Lazy>
              <ContactDetailPage />
            </Lazy>
          }
        />
        <Route
          path="lists"
          element={
            <Lazy>
              <ListsPage />
            </Lazy>
          }
        />
        <Route path="lists/:uuid/analytics" element={<NavigateToListTab tab={ListDetailTabIds.ANALYTICS} />} />
        <Route path="lists/:uuid/contacts" element={<NavigateToListTab tab={ListDetailTabIds.CONTACTS} />} />
        <Route path="lists/:uuid/sublists" element={<NavigateToListTab tab={ListDetailTabIds.SUBLISTS} />} />
        <Route
          path="lists/:uuid"
          element={
            <Lazy>
              <ListDetailPage />
            </Lazy>
          }
        />
        <Route
          path="reminders"
          element={
            <Lazy>
              <RemindersPage />
            </Lazy>
          }
        />
        <Route
          path="notifications"
          element={
            <Lazy>
              <NotificationsPage />
            </Lazy>
          }
        />
        <Route
          path="calendar"
          element={
            <Lazy>
              <CalendarPage />
            </Lazy>
          }
        />
        <Route
          path="booking-pages"
          element={
            <Lazy>
              <BookingPagesPage />
            </Lazy>
          }
        />
        <Route
          path="booking-pages/:uuid"
          element={
            <Lazy>
              <BookingPageDetailPage />
            </Lazy>
          }
        />
        <Route
          path="availability"
          element={
            <Lazy>
              <AvailabilityPage />
            </Lazy>
          }
        />
        <Route
          path="calendar-integrations"
          element={
            <Lazy>
              <CalendarIntegrationsPage />
            </Lazy>
          }
        />
        <Route
          path="jobs"
          element={
            <Lazy>
              <JobsPage />
            </Lazy>
          }
        />
        <Route
          path="batch-jobs"
          element={
            <Lazy>
              <BatchJobsPage />
            </Lazy>
          }
        />
        <Route
          path="goals"
          element={
            <Lazy>
              <GoalsPage />
            </Lazy>
          }
        />
        <Route
          path="forms"
          element={
            <Lazy>
              <FormsPage />
            </Lazy>
          }
        />
        <Route
          path="forms/:uuid"
          element={
            <Lazy>
              <FormDetailPage />
            </Lazy>
          }
        />
        <Route
          path="sender-profiles"
          element={
            <Lazy>
              <SenderProfilesPage />
            </Lazy>
          }
        />
        <Route
          path="integrations"
          element={
            <Lazy>
              <IntegrationsPage />
            </Lazy>
          }
        />
        <Route path="settings" element={<Navigate to={Routes.dashboard.settings_account} replace />} />
        <Route
          path="settings/account"
          element={
            <Lazy>
              <SettingsAccountPage />
            </Lazy>
          }
        />
        <Route
          path="settings/organisation"
          element={
            <Lazy>
              <SettingsOrganisationPage />
            </Lazy>
          }
        />
        <Route
          path="settings/activity"
          element={
            <Lazy>
              <SettingsActivityPage />
            </Lazy>
          }
        />
        <Route
          path="settings/api-keys"
          element={
            <Lazy>
              <SettingsApiKeysPage />
            </Lazy>
          }
        />
        <Route
          path="settings/connected-apps"
          element={
            <Lazy>
              <SettingsConnectedAppsPage />
            </Lazy>
          }
        />
        <Route
          path="settings/team"
          element={<Navigate to={Routes.dashboard.settings_organisation} replace />}
        />
        <Route
          path="settings/usage"
          element={
            <Lazy>
              <SettingsUsagePage />
            </Lazy>
          }
        />
        <Route
          path="analytics"
          element={
            <Lazy>
              <AnalyticsPage />
            </Lazy>
          }
        />
        <Route
          path="campaigns"
          element={
            <Lazy>
              <CampaignsPage />
            </Lazy>
          }
        />
        <Route
          path="campaigns/new"
          element={
            <Lazy>
              <NewCampaignPage />
            </Lazy>
          }
        />
        <Route
          path="campaigns/:uuid"
          element={
            <Lazy>
              <CampaignDetailPage />
            </Lazy>
          }
        />
        <Route
          path="campaigns/:uuid/edit"
          element={
            <Lazy>
              <EditCampaignPage />
            </Lazy>
          }
        />
        <Route
          path="send-history"
          element={
            <Lazy>
              <SendHistoryPage />
            </Lazy>
          }
        />
        <Route
          path="calls"
          element={
            <Lazy>
              <CallsPage />
            </Lazy>
          }
        />
        <Route
          path="call-scripts"
          element={
            <Lazy>
              <CallScriptsPage />
            </Lazy>
          }
        />
        <Route
          path="mail-tester"
          element={
            <Lazy>
              <MailTesterPage />
            </Lazy>
          }
        />
        <Route
          path="deliverability-monitor"
          element={
            <Lazy>
              <DeliverabilityMonitorPage />
            </Lazy>
          }
        />
        <Route
          path="domain-health"
          element={
            <Lazy>
              <MxToolboxPage />
            </Lazy>
          }
        />
        <Route
          path="message-templates"
          element={
            <Lazy>
              <MessageTemplatesPage />
            </Lazy>
          }
        />
        <Route
          path="sequences"
          element={
            <Lazy>
              <SequencesPage />
            </Lazy>
          }
        />
        <Route
          path="sequences/new"
          element={
            <Lazy>
              <NewSequencePage />
            </Lazy>
          }
        />
        <Route
          path="sequences/:uuid/edit"
          element={
            <Lazy>
              <EditSequencePage />
            </Lazy>
          }
        />
        <Route
          path="filters"
          element={
            <Lazy>
              <DashboardFiltersLayout />
            </Lazy>
          }
        >
          <Route
            index
            element={
              <Lazy>
                <FiltersPage />
              </Lazy>
            }
          />
          <Route
            path="new"
            element={
              <Lazy>
                <NewFilterPage />
              </Lazy>
            }
          />
          <Route
            path="scoring-instructions"
            element={
              <Lazy>
                <ScoringInstructionsPage />
              </Lazy>
            }
          />
          <Route path=":uuid/contacts" element={<NavigateToFilterTab tab={FilterDetailTabIds.CONTACTS} />} />
          <Route path=":uuid/jobs" element={<NavigateToFilterTab tab={FilterDetailTabIds.JOBS} />} />
          <Route path=":uuid/filter" element={<NavigateToFilterTab tab={FilterDetailTabIds.FILTER} />} />
          <Route path=":uuid/analytics" element={<NavigateToFilterTab tab={FilterDetailTabIds.ANALYTICS} />} />
          <Route
            path=":uuid"
            element={
              <Lazy>
                <FilterDetailPage />
              </Lazy>
            }
          />
        </Route>
        <Route
          path="admin"
          element={
            <ProtectedRoute requiredRoles={Permissions.admin_batch_jobs}>
              <Lazy>
                <AdminControlsPage />
              </Lazy>
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/system-status"
          element={
            <ProtectedRoute requiredRoles={Permissions.admin_batch_jobs}>
              <Lazy>
                <AdminSystemStatusPage />
              </Lazy>
            </ProtectedRoute>
          }
        />
      </Route>

      <Route
        path={Routes.unsubscribe}
        element={
          <Lazy>
            <UnsubscribeLayout />
          </Lazy>
        }
      >
        <Route
          index
          element={
            <Lazy>
              <UnsubscribePage />
            </Lazy>
          }
        />
      </Route>

      {/* Public booking pages (no account needed). manage is more specific than page, so order doesn't matter. */}
      <Route
        element={
          <Lazy>
            <PublicBookingLayout />
          </Lazy>
        }
      >
        <Route
          path={Routes.booking.manage}
          element={
            <Lazy>
              <ManageBookingPage />
            </Lazy>
          }
        />
        <Route
          path={Routes.booking.page}
          element={
            <Lazy>
              <PublicBookingPage />
            </Lazy>
          }
        />
        <Route
          path={Routes.booking.slug_page}
          element={
            <Lazy>
              <PublicBookingPage />
            </Lazy>
          }
        />
      </Route>

      <Route
        path={Routes.download}
        element={
          <Lazy>
            <DownloadLayout />
          </Lazy>
        }
      >
        <Route
          index
          element={
            <Lazy>
              <DownloadPage />
            </Lazy>
          }
        />
      </Route>

      {/* Landing page */}
      <Route
        path={Routes.root}
        element={
          <Lazy>
            <LandingPage />
          </Lazy>
        }
      />

      {/* Catch all */}
      <Route path="*" element={<Navigate to={Routes.root} replace />} />
    </ReactRoutes>
  );
}
