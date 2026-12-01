import React, { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  Pizza,
  Users,
  Tag,
  Truck,
  BarChart3,
  Settings,
  ArrowLeft,
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  LogOut,
} from 'lucide-react';
import { clsx } from 'clsx';
import { adminNavigation } from '../../config/navigation';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/Feedback';

const ICON_MAP: Record<string, React.ReactNode> = {
  'adm-dashboard': <LayoutDashboard className="w-4 h-4" />,
  'adm-orders': <ClipboardList className="w-4 h-4" />,
  'adm-products': <Pizza className="w-4 h-4" />,
  'adm-customers': <Users className="w-4 h-4" />,
  'adm-coupons': <Tag className="w-4 h-4" />,
  'adm-deliverers': <Truck className="w-4 h-4" />,
  'adm-reports': <BarChart3 className="w-4 h-4" />,
  'adm-settings': <Settings className="w-4 h-4" />,
};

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
    return <LoadingState message="Verificando credenciais administrativas..." />;
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFF7ED] dark:bg-stone-950 p-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-7 space-y-5 shadow-sm">
          <div className="flex items-center gap-3 text-[#F97316]">
            <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/50 flex items-center justify-center shrink-0">
              {user ? <ShieldAlert className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#292524] dark:text-stone-100">
                Acesso Restrito ao Painel
              </h1>
              <p className="text-xs text-[#78716C]">
                Exclusivo para o administrador autorizado
              </p>
            </div>
          </div>

          {user ? (
            <div className="space-y-4">
              <p className="text-sm text-[#78716C] dark:text-stone-400 leading-relaxed">
                A conta <span className="font-semibold text-[#292524] dark:text-stone-100">{user.email}</span> não
                tem permissão para acessar o painel da {settings.storeName}.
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
                <label className="block text-sm font-medium text-[#292524] dark:text-stone-200">
                  Senha do painel
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 pl-3.5 pr-10 py-2 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-[#F97316]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#292524] cursor-pointer"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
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

              <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => void handleResetPassword()}
                  className="text-[#F97316] hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  {sendingReset ? 'Enviando e-mail...' : 'Enviar e-mail de redefinição de senha'}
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

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 no-print">
        <div className="h-16 px-5 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800">
          <span className="font-display text-lg font-bold truncate">{settings.storeName}</span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const active =
              item.to === '/admin' ? pathname === '/admin' : pathname.startsWith(item.to);
            return (
              <Link
                key={item.id}
                to={item.to}
                className={clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                  active
                    ? 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                )}
              >
                {ICON_MAP[item.id]}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-200/80 dark:border-zinc-800 space-y-3">
          <p className="text-[11px] text-zinc-500 truncate" title={user.email ?? undefined}>
            {user.email}
          </p>
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/"
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Site público
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex items-center gap-1 text-xs font-medium text-red-600 hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </aside>

      {/* Conteúdo */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 border-b border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 overflow-x-auto">
            <span className="text-xs font-medium text-zinc-500 whitespace-nowrap">
              Painel Administrativo
            </span>
            <div className="flex lg:hidden items-center gap-1.5">
              {visibleNav.map((item) => {
                const active =
                  item.to === '/admin' ? pathname === '/admin' : pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className={clsx(
                      'px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap',
                      active
                        ? 'bg-orange-600 text-white'
                        : 'text-zinc-600 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <Link to="/" className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 whitespace-nowrap">
              Ver loja
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-xs font-medium text-red-600 hover:underline cursor-pointer whitespace-nowrap"
            >
              Sair
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
