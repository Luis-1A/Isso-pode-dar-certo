import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useCart } from '../../app/providers/CartProvider';
import type { AdminPermission, ModuleId } from '../../types/modules';
import { StoreHeader } from '../../components/layout/StoreHeader';
import { StoreFooter } from '../../components/layout/StoreFooter';
import { CartDrawer } from '../../modules/cart/CartDrawer';
import { ProductCustomizationModal } from '../../modules/products/ProductCustomizationModal';
import { AssistantWidget } from '../../modules/storefront/AssistantWidget';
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
const AdminKdsPage = lazy(() =>
  import('../../modules/admin/AdminKdsPage').then((m) => ({ default: m.AdminKdsPage }))
);
const AdminProductsPage = lazy(() =>
  import('../../modules/admin/AdminProductsPage').then((m) => ({ default: m.AdminProductsPage }))
);
const AdminInventoryPage = lazy(() =>
  import('../../modules/admin/AdminInventoryPage').then((m) => ({ default: m.AdminInventoryPage }))
);
const AdminCustomersPage = lazy(() =>
  import('../../modules/admin/AdminCustomersPage').then((m) => ({ default: m.AdminCustomersPage }))
);
const AdminPromotionsPage = lazy(() =>
  import('../../modules/admin/AdminPromotionsPage').then((m) => ({ default: m.AdminPromotionsPage }))
);
const AdminCashRegisterPage = lazy(() =>
  import('../../modules/admin/AdminCashRegisterPage').then((m) => ({
    default: m.AdminCashRegisterPage,
  }))
);
const AdminDeliverersPage = lazy(() =>
  import('../../modules/admin/AdminDeliverersPage').then((m) => ({ default: m.AdminDeliverersPage }))
);
const AdminReportsPage = lazy(() =>
  import('../../modules/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminLoyaltyPage = lazy(() =>
  import('../../modules/admin/AdminLoyaltyPage').then((m) => ({ default: m.AdminLoyaltyPage }))
);
const AdminStaffPage = lazy(() =>
  import('../../modules/admin/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage }))
);
const AdminNotificationsPage = lazy(() =>
  import('../../modules/admin/AdminNotificationsPage').then((m) => ({
    default: m.AdminNotificationsPage,
  }))
);
const AdminSettingsPage = lazy(() =>
  import('../../modules/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminSiteCustomizerPage = lazy(() =>
  import('../../modules/admin/AdminSiteCustomizerPage').then((m) => ({
    default: m.AdminSiteCustomizerPage,
  }))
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

function PermissionRouteGuard({
  permission,
  children,
}: {
  permission: AdminPermission;
  children: React.ReactNode;
}) {
  const { hasPermission } = useAuth();
  if (!hasPermission(permission)) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14">
        <EmptyState
          title="Acesso restrito"
          description="Seu perfil de acesso não possui permissão para visualizar este módulo."
        />
      </div>
    );
  }
  return <>{children}</>;
}

function PublicShell({ children }: { children: React.ReactNode }) {
  const { isModuleActive, products } = useStore();
  const { editingItem, closeItemEditor } = useCart();
  const editingProduct = editingItem
    ? products.find((p) => p.id === editingItem.productId && p.active) ?? null
    : null;

  return (
    <div className="min-h-screen flex flex-col">
      <StoreHeader />
      <main className="flex-1">{children}</main>
      <StoreFooter />
      {isModuleActive('cart') && <CartDrawer />}
      {isModuleActive('cart') && (
        <ProductCustomizationModal
          product={editingProduct}
          editingItem={editingItem}
          onClose={closeItemEditor}
        />
      )}
      {isModuleActive('assistant') && <AssistantWidget />}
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
            <Route
              index
              element={
                <PermissionRouteGuard permission="dashboard">
                  <AdminDashboardPage />
                </PermissionRouteGuard>
              }
            />
            <Route
              path="pedidos"
              element={
                <ModuleRouteGuard moduleId="orders">
                  <PermissionRouteGuard permission="orders">
                    <AdminOrdersPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="cozinha"
              element={
                <ModuleRouteGuard moduleId="kitchen">
                  <PermissionRouteGuard permission="kitchen">
                    <AdminKdsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="produtos"
              element={
                <ModuleRouteGuard moduleId="products">
                  <PermissionRouteGuard permission="products">
                    <AdminProductsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="estoque"
              element={
                <ModuleRouteGuard moduleId="inventory">
                  <PermissionRouteGuard permission="inventory">
                    <AdminInventoryPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="clientes"
              element={
                <ModuleRouteGuard moduleId="customers">
                  <PermissionRouteGuard permission="customers">
                    <AdminCustomersPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="promocoes"
              element={
                <ModuleRouteGuard moduleId="promotions">
                  <PermissionRouteGuard permission="promotions">
                    <AdminPromotionsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="cupons"
              element={
                <ModuleRouteGuard moduleId="coupons">
                  <PermissionRouteGuard permission="promotions">
                    <AdminPromotionsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="caixa"
              element={
                <ModuleRouteGuard moduleId="cashRegister">
                  <PermissionRouteGuard permission="cashRegister">
                    <AdminCashRegisterPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="entregadores"
              element={
                <ModuleRouteGuard moduleId="deliveryManagement">
                  <PermissionRouteGuard permission="deliverers">
                    <AdminDeliverersPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="relatorios"
              element={
                <ModuleRouteGuard moduleId="advancedReports">
                  <PermissionRouteGuard permission="reports">
                    <AdminReportsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="fidelidade"
              element={
                <ModuleRouteGuard moduleId="loyalty">
                  <PermissionRouteGuard permission="loyalty">
                    <AdminLoyaltyPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="funcionarios"
              element={
                <ModuleRouteGuard moduleId="staffPermissions">
                  <PermissionRouteGuard permission="staff">
                    <AdminStaffPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="notificacoes"
              element={
                <ModuleRouteGuard moduleId="notifications">
                  <PermissionRouteGuard permission="notifications">
                    <AdminNotificationsPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="personalizar"
              element={
                <ModuleRouteGuard moduleId="settings">
                  <PermissionRouteGuard permission="customizer">
                    <AdminSiteCustomizerPage />
                  </PermissionRouteGuard>
                </ModuleRouteGuard>
              }
            />
            <Route
              path="configuracoes"
              element={
                <ModuleRouteGuard moduleId="settings">
                  <PermissionRouteGuard permission="settings">
                    <AdminSettingsPage />
                  </PermissionRouteGuard>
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
