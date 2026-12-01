import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Clock, MapPin, Phone, X } from 'lucide-react';
import heroPizzaSuasImg from '../../assets/images/pizza_suas_hero_1796090368126.jpg';
import craftImg from '../../assets/images/craft_dough_prep_1796087873724.jpg';
import { useStore } from '../../app/providers/StoreProvider';
import { useCustomComponents } from '../../customization/components/ComponentRegistry';
import { brandConfig } from '../../config/brand';
import { isStoreCurrentlyOpen } from '../../utils/pricing';
import { formatCurrency } from '../../utils/formatters';
import { pageVariants, staggerContainerVariants, staggerItemVariants } from '../../customization/animations/presets';
import { ProductCustomizationModal } from '../products/ProductCustomizationModal';
import { Tabs, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/Button';
import type { Product } from '../../types/domain';

export function StorefrontPage() {
  const { categories, products, settings, loadingCatalog, isModuleActive } = useStore();
  const { ProductCard } = useCustomComponents();

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [showPromoBanner, setShowPromoBanner] = useState(true);

  const openStatus = useMemo(() => isStoreCurrentlyOpen(settings), [settings]);
  const promotionsEnabled = isModuleActive('promotions');

  const categoryTabs = useMemo(() => {
    const activeCats = categories.filter((c) => c.active);
    return [{ id: 'all', label: 'Todas' }, ...activeCats.map((c) => ({ id: c.id, label: c.name }))];
  }, [categories]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const featuredHighlights = useMemo(() => {
    return products.filter((p) => p.active && p.available && p.featured).slice(0, 3);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (onlyFeatured && !p.featured) return false;
      if (q) {
        const hay = `${p.name} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, selectedCategory, searchTerm, onlyFeatured]);

  return (
    <motion.div variants={pageVariants} initial="initial" animate="animate" exit="exit">
      {/* Banner promocional fino e dispensável */}
      {promotionsEnabled && showPromoBanner && (
        <div className="bg-[#DC4938] text-white text-xs py-2 px-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <p className="truncate font-medium">
              {settings.isDemoData
                ? 'Loja demonstrativa PIZZA SUAS · Use o cupom SUAS10 no carrinho para 10% OFF acima de R$ 35,00'
                : 'Peça direto pelo nosso cardápio digital · Use o cupom SUAS10 para 10% OFF'}
            </p>
            <button
              type="button"
              onClick={() => setShowPromoBanner(false)}
              aria-label="Fechar aviso promocional"
              className="p-0.5 hover:opacity-80 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Seção 1: Apresentação Principal PIZZA SUAS */}
      <section className="bg-[#FFF7ED] dark:bg-stone-900/60 border-b border-stone-200/70 dark:border-stone-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <p className="text-xs font-semibold text-[#DC4938] tracking-wide">
                {settings.storeName} · Forno ardente & massa de 48 horas
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#292524] dark:text-stone-100 leading-[1.08] text-balance">
                Sua pizza, do seu jeito, com sabor que fica na memória.
              </h1>
              <p className="text-base text-[#78716C] dark:text-stone-400 leading-relaxed max-w-xl">
                {settings.tagline || brandConfig.description}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a href="#cardapio">
                  <Button size="lg">Montar meu pedido</Button>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('cat-combos');
                    document.getElementById('cardapio')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-medium text-[#292524] dark:text-stone-100 hover:border-[#F97316] transition-colors cursor-pointer"
                >
                  Ver combos
                </button>
                <span className="text-sm text-[#78716C] dark:text-stone-400">
                  {openStatus.isOpen ? openStatus.reason : `Fechada · ${openStatus.reason}`}
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] sm:min-h-[340px] rounded-2xl overflow-hidden border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900">
                <img
                  src={heroPizzaSuasImg}
                  alt="Pizzas artesanais assadas na pedra da PIZZA SUAS"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Faixa de regras comerciais dinâmicas */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-stone-200/80 dark:border-stone-800 pt-6">
            <div>
              <span className="block text-xs text-[#78716C]">Tempo estimado</span>
              <span className="text-sm font-semibold text-[#292524] dark:text-stone-100 font-mono-tabular">
                ~{settings.estimatedMinutes} min
              </span>
            </div>
            <div>
              <span className="block text-xs text-[#78716C]">Pedido mínimo</span>
              <span className="text-sm font-semibold text-[#292524] dark:text-stone-100 font-mono-tabular">
                {formatCurrency(settings.minOrderValue)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-[#78716C]">Entrega padrão</span>
              <span className="text-sm font-semibold text-[#292524] dark:text-stone-100 font-mono-tabular">
                {formatCurrency(settings.deliveryFee)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-[#78716C]">Modalidades</span>
              <span className="text-sm font-semibold text-[#292524] dark:text-stone-100">
                {[settings.acceptDelivery && 'Entrega', settings.acceptPickup && 'Retirada']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Seção 2: Populares e Combos em Destaque */}
      {!loadingCatalog && featuredHighlights.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-2 space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
                Populares & Combos da Semana
              </h2>
              <p className="text-sm text-[#78716C] dark:text-stone-400 mt-1">
                Escolhas mais pedidas para começar seu pedido em segundos.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featuredHighlights.map((product) => (
              <ProductCard
                key={`pop-${product.id}`}
                product={product}
                categoryName={categoryNameMap.get(product.categoryId) ?? 'PIZZA SUAS'}
                onSelect={setActiveProduct}
              />
            ))}
          </div>
        </section>
      )}

      {/* Seção 3: Cardápio Completo */}
      <section id="cardapio" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
              Cardápio Completo
            </h2>
            <p className="text-sm text-[#78716C] dark:text-stone-400 mt-1">
              Explore pizzas tradicionais, especiais, doces, combos, bebidas e acompanhamentos.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar sabor, combo ou bebida..."
                className="w-full sm:w-64 pl-9 pr-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
              />
            </div>
            {promotionsEnabled && (
              <button
                type="button"
                onClick={() => setOnlyFeatured((v) => !v)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyFeatured
                    ? 'border-[#F97316] bg-[#FFF7ED] dark:bg-orange-950/40 text-[#DC4938] dark:text-orange-300'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-300'
                }`}
              >
                Somente destaques
              </button>
            )}
          </div>
        </div>

        <Tabs items={categoryTabs} activeId={selectedCategory} onChange={setSelectedCategory} />

        {loadingCatalog ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Skeleton key={n} className="h-80 w-full" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title="Nenhum item encontrado"
            description="Ajuste a busca ou selecione outra categoria para visualizar o cardápio."
            actionLabel="Limpar filtros"
            onAction={() => {
              setSelectedCategory('all');
              setSearchTerm('');
              setOnlyFeatured(false);
            }}
          />
        ) : (
          <motion.div
            variants={staggerContainerVariants}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {filteredProducts.map((product) => (
              <motion.div key={product.id} variants={staggerItemVariants}>
                <ProductCard
                  product={product}
                  categoryName={categoryNameMap.get(product.categoryId) ?? 'Cardápio'}
                  onSelect={setActiveProduct}
                />
              </motion.div>
            ))}
          </motion.div>
        )}
      </section>

      {/* Seção 4: Informações da Pizzaria, Horários e Contato */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src={craftImg}
              alt="Preparo artesanal da massa na cozinha da PIZZA SUAS"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
                Sobre a {settings.storeName} & Horários
              </h2>
              <p className="text-sm text-[#78716C] dark:text-stone-400 leading-relaxed">
                Cada massa descansa por 48 horas e é aberta na hora do pedido.{' '}
                {settings.isDemoData &&
                  'Os textos, endereços, telefones e preços exibidos nesta versão são dados demonstrativos editáveis no painel administrativo.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2">
                <p className="font-semibold text-[#292524] dark:text-stone-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#F97316]" />
                  Horários da semana
                </p>
                <div className="space-y-1 text-xs text-[#78716C] dark:text-stone-400">
                  {settings.openingHours.map((h) => (
                    <div key={h.dayOfWeek} className="flex justify-between gap-4">
                      <span>{h.label}</span>
                      <span className="font-mono-tabular">
                        {h.closed ? 'Fechado' : `${h.openTime} – ${h.closeTime}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <p className="font-semibold text-[#292524] dark:text-stone-100 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#F97316]" />
                  Endereço e Contato
                </p>
                <p className="text-xs text-[#78716C] dark:text-stone-400 leading-relaxed">
                  {settings.address}
                </p>
                <p className="text-xs text-[#78716C] dark:text-stone-400 flex items-center gap-1.5 font-mono-tabular">
                  <Phone className="w-3.5 h-3.5 text-[#F97316]" />
                  {settings.phone} · WhatsApp {settings.whatsapp}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ProductCustomizationModal
        product={activeProduct}
        onClose={() => setActiveProduct(null)}
      />
    </motion.div>
  );
}
