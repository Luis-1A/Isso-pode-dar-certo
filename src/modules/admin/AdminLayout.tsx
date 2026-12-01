import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  ClipboardList,
  Pizza,
  Users,
  Tag,
  Truck,
  BarChart3,
  Settings,
  ExternalLink,
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  Menu,
  ChevronRight,
} from 'lucide-react';
import { clsx } from 'clsx';
import { adminNavigation } from '../../config/navigation';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
import { pageVariants } from '../../customization/animations/presets';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Drawer } from '../../components/ui/Modal';
import { LoadingState } from '../../components/ui/Feedback';

const ICON_MAP: Record<string, React.ReactNode> = {
  'adm-dashboard': <LayoutDashboard className="w-4 h-4 shrink-0" />,
  'adm-orders': <ClipboardList className="w-4 h-4 shrink-0" />,
  'adm-products': <Pizza className="w-4 h-4 shrink-0" />,
  'adm-customers': <Users className="w-4 h-4 shrink-0" />,
  'adm-coupons': <Tag className="w-4 h-4 shrink-0" />,
  'adm-deliverers': <Truck className="w-4 h-4 shrink-0" />,
  'adm-reports': <BarChart3 className="w-4 h-4 shrink-0" />,
  'adm-settings': <Settings className="w-4 h-4 shrink-0" />,
};

const NAV_GROUPS: Array<{ title: string; ids: string[] }> = [
  { title: 'Operação', ids: ['adm-dashboard', 'adm-orders', 'adm-deliverers'] },
  { title: 'Catálogo & Clientes', ids: ['adm-products', 'adm-customers', 'adm-coupons'] },
  { title: 'Gestão', ids: ['adm-reports', 'adm-settings'] },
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
  const { user, authReady, isAdmin, signInAdmin, sendAdminPasswordReset, signOut, signingIn } =
    useAuth();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [email, setEmail] = useState(AUTHORIZED_ADMIN_EMAIL);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    const runRetention = () => {
      void ordersService.syncAndPurgeFinishedOrders(user.uid).catch((err) => {
        console.error('Erro na rotina automática de retenção de 7 dias:', err);
      });
    };
    runRetention();
    const timer = window.setInterval(runRetention, 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authReady, user, isAdmin]);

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
      await sendAdminPasswordReset();
      showToast({
        tone: 'success',
        title: 'E-mail de redefinição enviado',
        description: `Verifique a caixa de entrada de ${AUTHORIZED_ADMIN_EMAIL}.`,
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
        <LoadingState message="Verificando credenciais administrativas..." />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-stone-950 p-4 sm:p-6">
        <div className="max-w-md w-full rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-orange-50 dark:bg-orange-950/50 text-[#F97316] flex items-center justify-center shrink-0">
              {user ? <ShieldAlert className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#292524] dark:text-stone-100">
                Acesso Restrito ao Painel
              </h1>
              <p className="text-xs text-[#78716C] dark:text-stone-400">
                Exclusivo para o administrador autorizado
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
                não tem permissão para acessar o painel da {settings.storeName}.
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
                label="E-mail autorizado"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={AUTHORIZED_ADMIN_EMAIL}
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
                  Entrar no painel
                </Button>
                <Link to="/">
                  <Button type="button" variant="outline">
                    Voltar à loja
                  </Button>
                </Link>
              </div>

              <div className="pt-3 border-t border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between gap-2 text-xs">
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

  const visibleNav = adminNavigation.filter(
    (item) => !item.moduleId || isModuleActive(item.moduleId)
  );
  const currentSection =
    visibleNav.find((item) =>
      item.to === '/admin' ? pathname === '/admin' : pathname.startsWith(item.to)
    ) ?? visibleNav[0];

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full">
      {/* Navegação principal agrupada */}
      <nav aria-label="Navegação administrativa" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const items = group.ids
            .map((id) => visibleNav.find((n) => n.id === id))
            .filter((item): item is NonNullable<typeof item> => Boolean(item));
          if (items.length === 0) return null;

          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold text-[#78716C] dark:text-stone-500">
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
                        'flex items-center gap-3 px-3 min-h-10 py-2 rounded-lg text-sm transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]',
                        active
                          ? 'bg-orange-50 dark:bg-orange-950/50 text-[#EA580C] dark:text-orange-300 font-semibold'
                          : 'text-[#292524]/80 dark:text-stone-300 font-medium hover:bg-[#F3F4F6] dark:hover:bg-stone-800 hover:text-[#292524]'
                      )}
                    >
                      <span className={active ? 'text-[#F97316]' : 'text-[#78716C]'}>
                        {ICON_MAP[item.id]}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Rodapé da conta + acesso à loja + sair (único lugar, sem duplicação no cabeçalho) */}
      <div className="p-3 border-t border-[#E7E5E4] dark:border-stone-800 space-y-2 bg-[#F7F8FA]/60 dark:bg-stone-950/40">
        <div className="px-2 py-1.5">
          <p className="text-[11px] font-medium text-[#78716C] dark:text-stone-500">
            Administrador
          </p>
          <p
            className="text-xs font-medium text-[#292524] dark:text-stone-200 truncate"
            title={user.email ?? undefined}
          >
            {user.email}
          </p>
        </div>

        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center justify-between px-3 min-h-9 py-1.5 rounded-lg text-xs font-medium text-[#292524] dark:text-stone-300 hover:bg-[#F3F4F6] dark:hover:bg-stone-800 transition-colors"
        >
          <span>Site público</span>
          <ExternalLink className="w-3.5 h-3.5 text-[#78716C]" />
        </Link>

        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full flex items-center justify-between px-3 min-h-9 py-1.5 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
        >
          <span>Encerrar sessão</span>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-stone-950 text-[#292524] dark:text-stone-100">
      {/* Sidebar Desktop Fixa */}
      <aside className="hidden lg:flex w-[248px] shrink-0 flex-col border-r border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 sticky top-0 h-screen no-print">
        <div className="h-16 px-4 flex items-center gap-2.5 border-b border-[#E7E5E4] dark:border-stone-800 shrink-0">
          <img
            src={settings.logoUrl || '/images/pizzaSuasIcon.svg'}
            alt={settings.storeName}
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-contain shrink-0"
          />
          <span className="font-display text-base font-bold tracking-tight text-[#292524] dark:text-stone-100 truncate">
            {settings.storeName}
          </span>
        </div>
        {renderSidebarContent()}
      </aside>

      {/* Menu lateral recolhível Mobile */}
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={settings.storeName}
        side="left"
      >
        {renderSidebarContent(() => setMobileMenuOpen(false))}
      </Drawer>

      {/* Coluna Principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 border-b border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#292524] dark:text-stone-200 hover:bg-[#F3F4F6] dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
              aria-label="Abrir menu administrativo"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Caminho atual" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-[#78716C] dark:text-stone-400 hidden sm:inline whitespace-nowrap">
                Painel
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#78716C] hidden sm:inline shrink-0" />
              <span className="font-semibold text-[#292524] dark:text-stone-100 truncate">
                {currentSection?.label ?? 'Administração'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 min-w-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#78716C] dark:text-stone-400">
              <span className="w-7 h-7 rounded-full bg-[#F3F4F6] dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 flex items-center justify-center font-semibold text-[#292524] dark:text-stone-200 uppercase">
                {(user.email ?? 'A').charAt(0)}
              </span>
              <span className="max-w-[200px] truncate">{user.email}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <motion.div
            key={pathname}
            variants={pageVariants}
            initial="initial"
            animate="animate"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
