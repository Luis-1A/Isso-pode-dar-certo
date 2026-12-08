import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  ChefHat,
  Pizza,
  Package,
  Users,
  Tag,
  Wallet,
  Truck,
  BarChart3,
  Settings,
  Award,
  UserCheck,
  Bell,
  ExternalLink,
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  Menu,
  Paintbrush,
} from 'lucide-react';
import { clsx } from 'clsx';
import { adminNavigation } from '../../config/navigation';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
import { inventoryService } from '../../services/inventory/inventoryService';
import {
  evaluateOperationalAlerts,
  notificationsService,
} from '../../services/notifications/notificationsService';
import { getDefaultAdminLandingRoute, STAFF_ROLE_LABELS } from '../../utils/rbac';
import type { AdminNotification, Ingredient, Order } from '../../types/domain';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Card';
import { Drawer } from '../../components/ui/Modal';
import { LoadingState } from '../../components/ui/Feedback';

const ICON_MAP: Record<string, React.ReactNode> = {
  'adm-dashboard': <LayoutDashboard className="w-4 h-4 shrink-0" />,
  'adm-orders': <ClipboardList className="w-4 h-4 shrink-0" />,
  'adm-kitchen': <ChefHat className="w-4 h-4 shrink-0" />,
  'adm-deliverers': <Truck className="w-4 h-4 shrink-0" />,
  'adm-products': <Pizza className="w-4 h-4 shrink-0" />,
  'adm-inventory': <Package className="w-4 h-4 shrink-0" />,
  'adm-customers': <Users className="w-4 h-4 shrink-0" />,
  'adm-promotions': <Tag className="w-4 h-4 shrink-0" />,
  'adm-cash': <Wallet className="w-4 h-4 shrink-0" />,
  'adm-reports': <BarChart3 className="w-4 h-4 shrink-0" />,
  'adm-customizer': <Paintbrush className="w-4 h-4 shrink-0" />,
  'adm-loyalty': <Award className="w-4 h-4 shrink-0" />,
  'adm-staff': <UserCheck className="w-4 h-4 shrink-0" />,
  'adm-notifications': <Bell className="w-4 h-4 shrink-0" />,
  'adm-settings': <Settings className="w-4 h-4 shrink-0" />,
};

const NAV_GROUPS: Array<{ title: string; ids: string[] }> = [
  { title: 'Operação', ids: ['adm-dashboard', 'adm-orders', 'adm-kitchen', 'adm-deliverers'] },
  { title: 'Gestão', ids: ['adm-products', 'adm-inventory', 'adm-promotions', 'adm-customers', 'adm-loyalty'] },
  { title: 'Financeiro', ids: ['adm-cash', 'adm-reports'] },
  { title: 'Configurações', ids: ['adm-customizer', 'adm-staff', 'adm-notifications', 'adm-settings'] },
];

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'E-mail ou senha inválidos. Caso ainda não tenha definido esta senha no Firebase Auth, clique em "Enviar e-mail de redefinição de senha".';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O login por E-mail/Senha precisa estar ativado no Firebase Authentication.';
  }
  return err instanceof Error ? err.message : 'Não foi possível autenticar no painel.';
}

export function AdminLayout() {
  const { pathname } = useLocation();
  const {
    user,
    authReady,
    isAdmin,
    staffProfile,
    staffRole,
    hasPermission,
    signInAdmin,
    sendAdminPasswordReset,
    signOut,
    signingIn,
  } = useAuth();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);
  const latestOrdersRef = useRef<Order[]>([]);
  const latestIngredientsRef = useRef<Ingredient[]>([]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setBellOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    if (!hasPermission('reports') && !hasPermission('cashRegister')) return;

    const runRetention = () => {
      void ordersService.syncAndPurgeFinishedOrders(user.uid).catch((err) => {
        console.error('Erro na rotina automática de retenção de 7 dias:', err);
      });
    };
    runRetention();
    const timer = window.setInterval(runRetention, 30 * 60 * 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [authReady, user, isAdmin, staffRole]);

  const notificationsEnabled = isModuleActive('notifications');

  useEffect(() => {
    if (!authReady || !user || !isAdmin || !notificationsEnabled) return;

    const syncNow = () => {
      const drafts = evaluateOperationalAlerts({
        orders: latestOrdersRef.current,
        ingredients: latestIngredientsRef.current,
      });
      if (drafts.length > 0) {
        void notificationsService.syncOperationalNotifications(drafts);
      }
    };

    const unsubNotifs = notificationsService.subscribeNotifications(setNotifications, 40);
    const unsubOrders = ordersService.subscribeActiveAdminOrders((orders) => {
      latestOrdersRef.current = orders;
      syncNow();
    });
    const unsubIngs = isModuleActive('inventory')
      ? inventoryService.subscribeIngredients((ings) => {
          latestIngredientsRef.current = ings;
          syncNow();
        })
      : () => {};

    return () => {
      unsubNotifs();
      unsubOrders();
      unsubIngs();
    };
  }, [authReady, user, isAdmin, notificationsEnabled]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      await signInAdmin(email, password);
      setPassword('');
      showToast({ tone: 'success', title: 'Acesso liberado ao painel' });
    } catch (err) {
      setLoginError(mapAuthError(err));
    }
  };

  const handleResetPassword = async () => {
    setSendingReset(true);
    setLoginError(null);
    try {
      const target = email.trim();
      if (!target || !target.includes('@')) {
        setLoginError('Informe o e-mail da conta para receber a redefinição de senha.');
        return;
      }
      await sendAdminPasswordReset(target);
      showToast({
        tone: 'success',
        title: 'E-mail de redefinição enviado',
        description: `Verifique a caixa de entrada de ${target}.`,
      });
    } catch (err) {
      setLoginError(mapAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-stone-950 flex items-center justify-center">
        <LoadingState message="Verificando credenciais..." />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-stone-950 p-4 sm:p-6">
        <div className="max-w-md w-full rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-orange-50 dark:bg-orange-950/50 text-[#F97316] flex items-center justify-center shrink-0">
              {user ? <ShieldAlert className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h1 className="text-base font-bold text-[#292524] dark:text-stone-100">
                Acesso ao Painel
              </h1>
              <p className="text-xs text-[#78716C] dark:text-stone-400">
                Exclusivo para proprietário e equipe autorizada
              </p>
            </div>
          </div>

          {user ? (
            <div className="space-y-4">
              <p className="text-sm text-[#78716C] dark:text-stone-400 leading-relaxed">
                A conta{' '}
                <span className="font-semibold text-[#292524] dark:text-stone-100">
                  {user.email}
                </span>{' '}
                não tem permissão ativa para acessar o painel da {settings.storeName}.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => void signOut()}>
                  <LogOut className="w-4 h-4" />
                  Sair da conta atual
                </Button>
                <Link to="/">
                  <Button variant="outline">Voltar à loja</Button>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <Input
                label="E-mail da equipe ou proprietário"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@pizzaria.com"
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#292524] dark:text-stone-200"
                >
                  Senha do painel
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full min-h-10 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 pl-3.5 pr-10 py-2 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78716C] hover:text-[#292524] cursor-pointer"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs text-[#DC2626] dark:text-red-300 leading-relaxed">
                  {loginError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" loading={signingIn} className="flex-1">
                  Entrar
                </Button>
                <Link to="/">
                  <Button type="button" variant="outline">
                    Voltar à loja
                  </Button>
                </Link>
              </div>

              <div className="pt-3 border-t border-[#E7E5E4] dark:border-stone-800 text-xs">
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => void handleResetPassword()}
                  className="text-[#EA580C] hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  {sendingReset
                    ? 'Enviando e-mail...'
                    : 'Enviar e-mail de redefinição de senha'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Redireciona perfis operacionais (ex.: cozinha/atendente) da raiz /admin se não tiverem Visão Geral
  if (pathname === '/admin' && !hasPermission('dashboard')) {
    const landing = getDefaultAdminLandingRoute(staffProfile);
    if (landing !== '/admin') {
      return <Navigate to={landing} replace />;
    }
  }

  const visibleNav = adminNavigation.filter((item) => {
    const modOk = !item.moduleId || isModuleActive(item.moduleId);
    const permOk = !item.permission || hasPermission(item.permission);
    return modOk && permOk;
  });

  const currentSection =
    visibleNav.find((item) =>
      item.to === '/admin' ? pathname === '/admin' : pathname.startsWith(item.to)
    ) ?? visibleNav[0];

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full">
      <nav aria-label="Navegação administrativa" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const items = group.ids
            .map((id) => visibleNav.find((n) => n.id === id))
            .filter((item): item is NonNullable<typeof item> => Boolean(item));
          if (items.length === 0) return null;

          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[11px] font-medium text-[#78716C] dark:text-stone-500">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active =
                    item.to === '/admin' ? pathname === '/admin' : pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      onClick={onNavigate}
                      className={clsx(
                        'flex items-center justify-between gap-2 px-3 min-h-9 py-1.5 rounded-lg text-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]',
                        active
                          ? 'bg-orange-50 dark:bg-orange-950/50 text-[#EA580C] dark:text-orange-300 font-semibold'
                          : 'text-[#292524]/80 dark:text-stone-300 font-medium hover:bg-[#F3F4F6] dark:hover:bg-stone-800 hover:text-[#292524]'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={active ? 'text-[#F97316]' : 'text-[#78716C]'}>
                          {ICON_MAP[item.id]}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'adm-notifications' && unreadNotifications.length > 0 && (
                        <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#F97316] text-white">
                          {unreadNotifications.length}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E7E5E4] dark:border-stone-800 space-y-1.5">
        <div className="px-2 py-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#292524] dark:text-stone-200 truncate">
              {staffProfile?.displayName || user.displayName || 'Equipe'}
            </span>
            {staffRole && <Badge tone="neutral">{STAFF_ROLE_LABELS[staffRole]}</Badge>}
          </div>
          <p
            className="text-[11px] font-medium text-[#78716C] dark:text-stone-400 truncate"
            title={user.email ?? undefined}
          >
            {user.email}
          </p>
        </div>

        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center justify-between px-2.5 min-h-9 py-1.5 rounded-lg text-xs font-medium text-[#292524] dark:text-stone-300 hover:bg-[#F3F4F6] dark:hover:bg-stone-800 transition-colors"
        >
          <span>Ver loja</span>
          <ExternalLink className="w-3.5 h-3.5 text-[#78716C]" />
        </Link>

        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full flex items-center justify-between px-2.5 min-h-9 py-1.5 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
        >
          <span>Sair</span>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      style={
        {
          '--color-primary': '#F97316',
          '--color-primary-hover': '#EA580C',
          '--color-secondary': '#DC4938',
          '--color-cream': '#FFF7ED',
        } as React.CSSProperties
      }
      className="min-h-screen flex bg-[#F7F8FA] dark:bg-stone-950 text-[#292524] dark:text-stone-100"
    >
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 sticky top-0 h-screen no-print">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#E7E5E4] dark:border-stone-800 shrink-0">
          <img
            src={settings.logoUrl || '/images/pizzaSuasIcon.svg'}
            alt={settings.storeName}
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded object-contain shrink-0"
          />
          <span className="font-display text-sm font-bold tracking-tight text-[#292524] dark:text-stone-100 truncate">
            {settings.storeName}
          </span>
        </div>
        {renderSidebarContent()}
      </aside>

      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={settings.storeName}
        side="left"
      >
        {renderSidebarContent(() => setMobileMenuOpen(false))}
      </Drawer>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#292524] dark:text-stone-200 hover:bg-[#F3F4F6] dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
              aria-label="Abrir menu administrativo"
            >
              <Menu className="w-5 h-5" />
            </button>

            <span className="text-sm font-semibold text-[#292524] dark:text-stone-100 truncate">
              {currentSection?.label ?? 'Painel'}
            </span>
          </div>

          {notificationsEnabled && hasPermission('notifications') && (
            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((v) => !v)}
                aria-label="Abrir centro de notificações"
                className="relative p-2 rounded-lg border border-[#E7E5E4] dark:border-stone-800 hover:bg-[#F7F8FA] dark:hover:bg-stone-800 text-[#292524] dark:text-stone-200 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#F97316] text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                    {unreadNotifications.length}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 shadow-lg z-30 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#292524] dark:text-stone-100">
                      Notificações ({unreadNotifications.length})
                    </span>
                    <Link
                      to="/admin/notificacoes"
                      onClick={() => setBellOpen(false)}
                      className="text-xs font-semibold text-[#EA580C] hover:underline"
                    >
                      Ver todas
                    </Link>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E7E5E4] dark:divide-stone-800">
                    {unreadNotifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#78716C] text-center">
                        Nenhum alerta pendente no momento.
                      </p>
                    ) : (
                      unreadNotifications.slice(0, 6).map((n) => (
                        <Link
                          key={n.id}
                          to={n.link}
                          onClick={() => {
                            setBellOpen(false);
                            void notificationsService.markAsRead(n.id, user.uid);
                          }}
                          className="block px-4 py-3 hover:bg-[#F7F8FA] dark:hover:bg-stone-800/50 transition-colors"
                        >
                          <p className="text-xs font-semibold text-[#292524] dark:text-stone-100">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-[#78716C] mt-0.5 line-clamp-2">
                            {n.message}
                          </p>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
