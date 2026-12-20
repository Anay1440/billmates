import { Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./context/AuthContext";
import { OfflineProvider } from "./offline/OfflineContext";
import { AppShell } from "./components/AppShell";
import { AuthPage } from "./pages/AuthPage";
import { VerifyEmailPage } from "./pages/VerifyEmailPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { HomePage } from "./pages/HomePage";
import { GroupsPage } from "./pages/GroupsPage";
import { FriendsPage } from "./pages/FriendsPage";
import { ActivityPage } from "./pages/ActivityPage";
import { SettingsPage } from "./pages/SettingsPage";
import { OAuthConsentPage } from "./pages/OAuthConsentPage";
import { OAuthApprovePage } from "./pages/OAuthApprovePage";
import { InvitePage } from "./pages/InvitePage";
import { AttachmentUploadPage } from "./pages/AttachmentUploadPage";

export default function AuthenticatedApp() {
  return (
    <AuthProvider>
      <OfflineProvider>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/oauth/consent" element={<OAuthConsentPage />} />
          <Route path="/oauth/approve" element={<OAuthApprovePage />} />
          <Route path="/invite/:inviteId" element={<InvitePage />} />
          <Route
            path="/attach/:expenseId/:attachmentId"
            element={<AttachmentUploadPage />}
          />
          <Route path="/app" element={<AppShell />}>
            <Route index element={<Navigate to="/app/home" replace />} />
            <Route path="home" element={<HomePage />} />
            <Route path="groups" element={<GroupsPage />} />
            <Route path="groups/:groupId" element={<GroupsPage />} />
            <Route
              path="groups/:groupId/settings"
              element={<GroupsPage settings />}
            />
            <Route
              path="groups/:groupId/settings/members"
              element={<GroupsPage settings settingsSection="members" />}
            />
            <Route
              path="groups/:groupId/settings/import-export"
              element={<GroupsPage settings settingsSection="import-export" />}
            />
            <Route
              path="groups/:groupId/settings/recurring"
              element={<GroupsPage settings settingsSection="recurring" />}
            />
            <Route path="friends/add" element={<FriendsPage adding />} />
            <Route path="friends/:friendUid" element={<FriendsPage />} />
            <Route
              path="friends/:friendUid/settings"
              element={<FriendsPage settings />}
            />
            <Route
              path="friends/:friendUid/settings/recurring"
              element={<FriendsPage settings settingsSection="recurring" />}
            />
            <Route path="friends" element={<FriendsPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </OfflineProvider>
    </AuthProvider>
  );
}
