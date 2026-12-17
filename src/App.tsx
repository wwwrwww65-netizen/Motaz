import React, { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppErrorBoundary, scrollAppToTop } from './components/ui/DesignSystem';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';
import { SplashScreen, WelcomeAuthScreen } from './features/auth/SplashAndWelcome';
import { FactoryOnboardingWizard } from './features/onboarding/FactoryOnboardingWizard';
import { AppLayout } from './layouts/AppLayout';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { RequisitionsPage } from './features/procurement/RequisitionsPage';
import { RfqsPage } from './features/procurement/RfqsPage';
import { PurchaseOrdersPage } from './features/procurement/PurchaseOrdersPage';
import { SuppliersPage } from './features/suppliers/SuppliersPage';
import { ItemsPage } from './features/items/ItemsPage';
import { ShipmentsPage } from './features/shipping/ShipmentsPage';
import { CustomsPage } from './features/shipping/CustomsPage';
import { PaymentsPage } from './features/finance/PaymentsPage';
import { LandedCostPage } from './features/finance/LandedCostPage';
import { WarehousesPage } from './features/warehouses/WarehousesPage';
import { TasksPage } from './features/tasks/TasksPage';
import { DocumentsPage } from './features/documents/DocumentsPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { AdminPage } from './features/admin/AdminPage';
import { SettingsPage } from './features/settings/SettingsPage';

const AppShell: React.FC = () => {
  const { authReady, user, activeFactory, showOnboarding, loadingWorkspace, setShowOnboarding } =
    useWorkspace();
  const theme = useAppStore((s) => s.theme);

  // Listen to OS dark-mode changes when theme === 'system'
  useEffect(() => {
    applyThemeToDocument(theme);
    if (theme !== 'system' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  useEffect(() => {
    scrollAppToTop();
  }, [authReady, user?.uid, showOnboarding, activeFactory?.id]);

  if (!authReady) {
    return <SplashScreen />;
  }

  if (!user) {
    return <WelcomeAuthScreen />;
  }

  if (!activeFactory && loadingWorkspace) {
    return <SplashScreen />;
  }

  if (showOnboarding || !activeFactory) {
    return <FactoryOnboardingWizard onComplete={() => setShowOnboarding(false)} />;
  }

  return (
    <HashRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/requisitions" element={<RequisitionsPage />} />
          <Route path="/rfqs" element={<RfqsPage />} />
          <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="/items" element={<ItemsPage />} />
          <Route path="/shipments" element={<ShipmentsPage />} />
          <Route path="/customs" element={<CustomsPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/landed-cost" element={<LandedCostPage />} />
          <Route path="/warehouses" element={<WarehousesPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </HashRouter>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <WorkspaceProvider>
        <AppShell />
      </WorkspaceProvider>
    </AppErrorBoundary>
  );
}
