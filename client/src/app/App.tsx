import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import type { UserRole } from '@campustrack/shared';
import { AuthProvider } from '@/context/AuthContext';
import { AppShell } from '@/layouts/AppShell';
import { ProtectedRoute, RoleGate } from '@/routes/guards';
import {
  ForgotPasswordPage,
  InvitationPage,
  LoginPage,
  RegisterPage,
  SetupPage
} from '@/pages/AuthPages';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { AssetsPage } from '@/pages/assets/AssetsPage';
import { AssetFormPage } from '@/pages/assets/AssetFormPage';
import { AssetDetailPage } from '@/pages/assets/AssetDetailPage';
import { MyAssetsPage } from '@/pages/assets/MyAssetsPage';
import { MaintenancePage } from '@/pages/assets/MaintenancePage';
import { QrCentrePage } from '@/pages/assets/QrCentrePage';
import { ScannerPage } from '@/pages/assets/ScannerPage';
import { PublicAssetPage } from '@/pages/assets/PublicAssetPage';
import { DepartmentsPage } from '@/pages/admin/DepartmentsPage';
import { UsersPage } from '@/pages/admin/UsersPage';
import { ApprovalsPage } from '@/pages/admin/ApprovalsPage';
import { SettingsPage } from '@/pages/admin/SettingsPage';
import { AllotmentsPage } from '@/pages/workflows/AllotmentsPage';
import { TransfersPage } from '@/pages/workflows/TransfersPage';
import { ReservationsPage } from '@/pages/workflows/ReservationsPage';
import { ProcurementPage } from '@/pages/workflows/ProcurementPage';
import { WarrantyPage } from '@/pages/warranty/WarrantyPage';
import { ActivityPage } from '@/pages/activity/ActivityPage';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { ReportsPage } from '@/pages/reports/ReportsPage';
import { ImportPage } from '@/pages/imports/ImportPage';
import { VerificationPage } from '@/pages/verification/VerificationPage';
import { VerificationDetailPage } from '@/pages/verification/VerificationDetailPage';
import { ProfilePage } from '@/pages/profile/ProfilePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
});

const ADMIN: UserRole[] = ['ADMIN'];
const MANAGERS: UserRole[] = ['ADMIN', 'DEPARTMENT_HEAD'];

function admin(children: ReactNode) {
  return <RoleGate roles={ADMIN}>{children}</RoleGate>;
}

function managers(children: ReactNode) {
  return <RoleGate roles={MANAGERS}>{children}</RoleGate>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/a/:token" element={<PublicAssetPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/invitation" element={<InvitationPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route index element={<OverviewPage />} />
                <Route path="assets" element={<AssetsPage />} />
                <Route path="assets/new" element={managers(<AssetFormPage />)} />
                <Route path="assets/:id" element={<AssetDetailPage />} />
                <Route path="assets/:id/edit" element={managers(<AssetFormPage />)} />
                <Route path="my-assets" element={<MyAssetsPage />} />
                <Route path="maintenance" element={managers(<MaintenancePage />)} />
                <Route path="qr" element={managers(<QrCentrePage />)} />
                <Route path="scan" element={<ScannerPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />

                <Route path="allotments" element={managers(<AllotmentsPage />)} />
                <Route path="transfers" element={<TransfersPage />} />
                <Route path="reservations" element={<ReservationsPage />} />
                <Route path="procurement" element={<ProcurementPage />} />
                <Route path="warranty" element={<WarrantyPage />} />

                <Route path="verification" element={<VerificationPage />} />
                <Route path="verification/:id" element={<VerificationDetailPage />} />

                <Route path="reports" element={managers(<ReportsPage />)} />
                <Route path="activity" element={admin(<ActivityPage />)} />
                <Route path="imports" element={admin(<ImportPage />)} />

                <Route path="approvals" element={admin(<ApprovalsPage />)} />
                <Route path="departments" element={admin(<DepartmentsPage />)} />
                <Route path="users" element={admin(<UsersPage />)} />
                <Route path="settings" element={admin(<SettingsPage />)} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          <Toaster position="top-right" richColors closeButton />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
