import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShoppingBag, Menu, X, Sun, Moon, LogOut } from 'lucide-react';
import { publicNavigation } from '../../config/navigation';
import { brandConfig } from '../../config/brand';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useCart } from '../../app/providers/CartProvider';
import { useTheme } from '../../customization/themes/ThemeProvider';
import { Button } from '../ui/Button';
import { clsx } from 'clsx';

export function StoreHeader() {
  const { pathname } = useLocation();
  const { user, isAdmin, signOut } = useAuth();
  const { settings, isModuleActive } = useStore();
  const { totalItemsCount, openDrawer } = useCart();
  const { themeMode, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleLinks = publicNavigation.filter((item) => {
    if (item.moduleId && !isModuleActive(item.moduleId)) return false;
    if (item.requiresAdmin && !isAdmin) return false;
    if (item.requiresAuth && !user) return false;
    return true;
  });

  const cartEnabled = isModuleActive('cart');
  const logoSrc = settings.logoUrl || brandConfig.logoUrl;

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 dark:border-stone-800 bg-white/95 dark:bg-stone-950/95 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zona 1: Símbolo original + Wordmark em linha única */}
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-[#292524] dark:text-stone-100 whitespace-nowrap shrink-0"
        >
          <img
            src={logoSrc}
            alt={settings.storeName || brandConfig.displayName}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-contain shrink-0"
          />
          <span>{settings.storeName || brandConfig.displayName}</span>
        </Link>

        {/* Zona 2: Links de navegação */}
        <nav className="hidden md:flex items-center gap-6">
          {visibleLinks.map((link) => {
            const active =
              link.to === '/' ? pathname === '/' : pathname.startsWith(link.to);
            return (
              <Link
                key={link.id}
                to={link.to}
                className={clsx(
                  'text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5',
                  active
                    ? 'text-[#F97316] border-b-2 border-[#F97316]'
                    : 'text-[#78716C] dark:text-stone-400 hover:text-[#292524] dark:hover:text-stone-100'
                )}
              >
                {link.label}
              </Link>
            );
          })}
          {user && (
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#78716C] dark:text-stone-400 hover:text-[#292524] dark:hover:text-stone-100 whitespace-nowrap shrink-0 cursor-pointer"
              title={user.email ?? undefined}
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Alternar tema"
            className="p-1.5 rounded-md text-[#78716C] hover:text-[#292524] dark:hover:text-stone-100 cursor-pointer shrink-0"
          >
            {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </nav>

        {/* Zona 3: Ação primária */}
        <div className="flex items-center gap-2 shrink-0">
          {cartEnabled && (
            <Button size="sm" onClick={openDrawer} aria-label="Abrir sacola de pedidos">
              <ShoppingBag className="w-4 h-4" />
              <span>Sacola</span>
              <span className="font-mono-tabular">({totalItemsCount})</span>
            </Button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg text-[#292524] dark:text-stone-200 hover:bg-orange-50 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Abrir menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Menu Mobile */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-4 py-3 space-y-2">
          {visibleLinks.map((link) => (
            <Link
              key={link.id}
              to={link.to}
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-[#292524] dark:text-stone-200"
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOut();
                }}
                className="text-sm font-medium text-[#78716C] dark:text-stone-300 py-1.5 cursor-pointer"
              >
                Sair do painel
              </button>
            ) : (
              <span className="text-xs text-[#78716C]">Pedido rápido sem cadastro</span>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg text-[#78716C] dark:text-stone-300 cursor-pointer"
              aria-label="Alternar tema"
            >
              {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
