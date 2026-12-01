import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from '../../app/providers/StoreProvider';
import type { ModuleId } from '../../types/modules';
import { StoreHeader } from '../../components/layout/StoreHeader';
import { StoreFooter } from '../../components/layout/StoreFooter';
import { CartDrawer } from '../../modules/cart/CartDrawer';
import { LoadingState, EmptyState } from '../../components/ui/Feedback';

const StorefrontPage = lazy(() =>
  import('../../modules/storefront/StorefrontPage').then((m) => ({ default: m.StorefrontPage }))
);
const CheckoutPage = lazy(() =>
  import('../../modules/checkout/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const TrackingPage = lazy(() =>
  import('../../modules/tracking/TrackingPage').then((m) => ({ default: m.TrackingPage }))
);
const CustomerOrdersPage = lazy(() =>
  import('../../modules/orders/CustomerOrdersPage').then((m) => ({ default: m.CustomerOrdersPage }))
);
const AdminLayout = lazy(() =>
  import('../../modules/admin/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AdminDashboardPage = lazy(() =>
  import('../../modules/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminOrdersPage = lazy(() =>
  import('../../modules/admin/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage }))
);
const AdminProductsPage = lazy(() =>
  import('../../modules/admin/AdminProductsPage').then((m) => ({ default: m.AdminProductsPage }))
);
const AdminCustomersPage = lazy(() =>
  import('../../modules/admin/AdminCustomersPage').then((m) => ({ default: m.AdminCustomersPage }))
);
const AdminCouponsPage = lazy(() =>
  import('../../modules/admin/AdminCouponsPage').then((m) => ({ default: m.AdminCouponsPage }))
);
const AdminDeliverersPage = lazy(() =>
  import('../../modules/admin/AdminDeliverersPage').then((m) => ({ default: m.AdminDeliverersPage }))
);
const AdminReportsPage = lazy(() =>
  import('../../modules/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('../../modules/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

function ModuleRouteGuard({
  moduleId,
  children,
}: {
  moduleId: ModuleId;
  children: React.ReactNode;
}) {
  const { isModuleActive } = useStore();
  if (!isModuleActive(moduleId)) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14">
        <EmptyState
          title="Recurso indisponível nesta instalação"
          description="Este módulo está desativado nas configurações desta pizzaria."
        />
      </div>
    );
  }
  return <>{children}</>;
}

function PublicShell({ children }: { children: React.ReactNode }) {
  const { isModuleActive } = useStore();
  return (
    <div className="min-h-screen flex flex-col">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <StoreFooter />
      {isModuleActive('cart') && <CartDrawer />}
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingState message="Carregando módulo..." />}>
        <Routes>
          <Route
            path="/"
            element={
              <PublicShell>
                <StorefrontPage />
              </PublicShell>
            }
          />
          <Route
            path="/checkout"
            element={
              <PublicShell>
                <ModuleRouteGuard moduleId="checkout">
                  <CheckoutPage />
                </ModuleRouteGuard>
              </PublicShell>
            }
          />
          <Route
            path="/rastrear"
            element={
              <PublicShell>
                <ModuleRouteGuard moduleId="orderTracking">
                  <TrackingPage />
                </ModuleRouteGuard>
              </PublicShell>
            }
          />
          <Route
            path="/rastrear/:token"
            element={
              <PublicShell>
                <ModuleRouteGuard moduleId="orderTracking">
                  <TrackingPage />
                </ModuleRouteGuard>
              </PublicShell>
            }
          />
          <Route
            path="/meus-pedidos"
            element={
              <PublicShell>
                <ModuleRouteGuard moduleId="orders">
                  <CustomerOrdersPage />
                </ModuleRouteGuard>
              </PublicShell>
            }
          />

          {/* Painel Administrativo */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="pedidos"
              element={
                <ModuleRouteGuard moduleId="orders">
                  <AdminOrdersPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="produtos"
              element={
                <ModuleRouteGuard moduleId="products">
                  <AdminProductsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="clientes"
              element={
                <ModuleRouteGuard moduleId="customers">
                  <AdminCustomersPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="cupons"
              element={
                <ModuleRouteGuard moduleId="coupons">
                  <AdminCouponsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="entregadores"
              element={
                <ModuleRouteGuard moduleId="deliveryManagement">
                  <AdminDeliverersPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="relatorios"
              element={
                <ModuleRouteGuard moduleId="advancedReports">
                  <AdminReportsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="configuracoes"
              element={
                <ModuleRouteGuard moduleId="settings">
                  <AdminSettingsPage />
                </ModuleRouteGuard>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
