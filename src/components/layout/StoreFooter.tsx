import { Link } from 'react-router-dom';
import { brandConfig } from '../../config/brand';
import { useStore } from '../../app/providers/StoreProvider';
import { isSafeAssetUrl } from '../../schemas/siteCustomization';

export function StoreFooter() {
  const { settings, isModuleActive } = useStore();
  const logoSrc =
    settings.logoUrl && isSafeAssetUrl(settings.logoUrl, false)
      ? settings.logoUrl
      : brandConfig.logoUrl;

  return (
    <footer className="border-t border-stone-200/80 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)]/70 dark:bg-stone-900 mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <img
              src={logoSrc}
              alt={settings.storeName || brandConfig.displayName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-contain"
            />
            <h3 className="font-display text-lg font-bold text-[#292524] dark:text-stone-100">
              {settings.storeName || brandConfig.displayName}
            </h3>
          </div>
          <p className="text-sm text-[#78716C] dark:text-stone-400 leading-relaxed">
            {settings.tagline || brandConfig.description}
          </p>
          {settings.isDemoData && (
            <p className="text-xs text-[var(--color-secondary,#DC4938)] dark:text-orange-400 font-medium">
              Loja demonstrativa configurável pelo painel administrativo.
            </p>
          )}
        </div>

        <div className="space-y-2 text-sm text-[#78716C] dark:text-stone-400">
          <p className="font-semibold text-[#292524] dark:text-stone-100">Atendimento e Endereço</p>
          <p>{settings.address}</p>
          {settings.locationNote && <p className="text-xs">{settings.locationNote}</p>}
          <p className="font-mono-tabular">
            {settings.phone} · WhatsApp {settings.whatsapp}
          </p>
          {(settings.contactEmail || settings.instagramHandle) && (
            <p className="text-xs">
              {[settings.contactEmail, settings.instagramHandle].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        <div className="space-y-2 text-sm">
          <p className="font-semibold text-[#292524] dark:text-stone-100">Navegação</p>
          <div className="flex flex-col gap-1.5 text-[#78716C] dark:text-stone-400">
            <Link to="/" className="hover:text-[var(--color-primary,#F97316)] transition-colors">
              Cardápio
            </Link>
            {isModuleActive('orderTracking') && (
              <Link to="/rastrear" className="hover:text-[var(--color-primary,#F97316)] transition-colors">
                Rastrear pedido
              </Link>
            )}
            <Link to="/meus-pedidos" className="hover:text-[var(--color-primary,#F97316)] transition-colors">
              Meus pedidos
            </Link>
            <Link to="/admin" className="hover:text-[var(--color-primary,#F97316)] transition-colors">
              Painel administrativo
            </Link>
          </div>
        </div>
      </div>
      <div className="border-t border-stone-200/70 dark:border-stone-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#78716C]">
          <span>
            © {new Date().getFullYear()} {settings.storeName}. Instalação independente.
          </span>
          <span>
            {settings.isDemoData ? 'Ambiente de demonstração' : 'Atendimento ativo'}
          </span>
        </div>
      </div>
    </footer>
  );
}
