import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, Clock, MapPin, Phone, X, Info, Mail, AtSign, ShoppingBag, ArrowRight, Sparkles, Tag } from 'lucide-react';
import heroPizzaSuasImg from '../../assets/images/pizza_suas_hero_1796090368126.jpg';
import craftImg from '../../assets/images/craft_dough_prep_1796087873724.jpg';
import { useStore } from '../../app/providers/StoreProvider';
import { useCart } from '../../app/providers/CartProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { brandConfig } from '../../config/brand';
import { DEFAULT_HOME_PAGE_CONFIG } from '../../config/siteCustomization';
import { isSafeAssetUrl, normalizeHomePageConfig, normalizeSections } from '../../schemas/siteCustomization';
import { buildCustomizationCssVars } from '../../customization/themes/ThemeProvider';
import { DefaultProductCard, HorizontalProductCard } from '../products/ProductCard';
import { isStoreCurrentlyOpen } from '../../utils/pricing';
import { isComboAvailableNow, isWithinScheduleWindow } from '../../utils/promotionsEngine';
import { promotionsService } from '../../services/promotions/promotionsService';
import { formatCurrency } from '../../utils/formatters';
import { pageVariants, popSpringTransition, staggerContainerVariants, staggerItemVariants } from '../../customization/animations/presets';
import { ProductCustomizationModal } from '../products/ProductCustomizationModal';
import { Tabs, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/Button';
import type { Category, Combo, Product, Promotion, StoreSettings } from '../../types/domain';

export interface StorefrontViewProps {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  loadingCatalog: boolean;
  promotionsEnabled: boolean;
  previewMode?: boolean;
}

export function StorefrontView({
  settings,
  categories,
  products,
  loadingCatalog,
  promotionsEnabled,
  previewMode = false,
}: StorefrontViewProps) {
  const { addItem, totalItemsCount, subtotal, openDrawer, drawerOpen } = useCart();
  const { showToast } = useToast();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [showPromoBanner, setShowPromoBanner] = useState(true);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);

  useEffect(() => {
    if (!promotionsEnabled || previewMode) {
      setCombos([]);
      setPromotions([]);
      return;
    }
    const unsubCombos = promotionsService.subscribeActiveCombos(setCombos);
    const unsubPromos = promotionsService.subscribeActivePromotions(setPromotions);
    return () => {
      unsubCombos();
      unsubPromos();
    };
  }, [promotionsEnabled, previewMode]);

  const availableCombos = useMemo(
    () => (promotionsEnabled ? combos.filter((c) => isComboAvailableNow(c)) : []),
    [combos, promotionsEnabled]
  );

  const availablePromotions = useMemo(
    () =>
      promotionsEnabled
        ? promotions.filter(
            (p) =>
              p.active &&
              p.usedCount < p.maxUses &&
              isWithinScheduleWindow({
                startsAt: p.startsAt,
                endsAt: p.endsAt,
                daysOfWeek: p.daysOfWeek,
              })
          )
        : [],
    [promotions, promotionsEnabled]
  );

  const openStatus = useMemo(() => isStoreCurrentlyOpen(settings), [settings]);
  const home = useMemo(
    () => normalizeHomePageConfig(settings.homePage ?? DEFAULT_HOME_PAGE_CONFIG),
    [settings.homePage]
  );
  const orderedSections = useMemo(() => normalizeSections(home.sections), [home.sections]);
  const scopedCssVars = useMemo(
    () =>
      buildCustomizationCssVars({
        primaryColor: settings.primaryColor,
        secondaryColor: settings.secondaryColor,
        themeId: settings.themeId,
      }) as React.CSSProperties,
    [settings.primaryColor, settings.secondaryColor, settings.themeId]
  );

  const CardComponent =
    settings.cardStyle === 'horizontal' ? HorizontalProductCard : DefaultProductCard;

  const heroSrc =
    settings.heroImageUrl && isSafeAssetUrl(settings.heroImageUrl, false)
      ? settings.heroImageUrl
      : heroPizzaSuasImg;

  const storySrc =
    settings.storyImageUrl && isSafeAssetUrl(settings.storyImageUrl, false)
      ? settings.storyImageUrl
      : craftImg;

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

  const handleSelectProduct = (product: Product) => {
    if (previewMode) return;
    setActiveProduct(product);
  };

  const handleQuickAdd = (product: Product) => {
    if (previewMode || !product.available) return;
    const sizeObj = product.sizes[0];
    const unitPrice = sizeObj ? sizeObj.price : product.basePrice;
    addItem({
      productId: product.id,
      productName: product.name,
      imageUrl: product.imageUrl,
      quantity: 1,
      unitPrice,
      customization: {
        sizeId: sizeObj?.id ?? 'unico',
        sizeLabel: sizeObj?.label ?? 'Padrão',
        flavorIds: [product.id],
        flavorNames: [product.name],
        addons: [],
        removedIngredients: [],
        notes: '',
      },
    });
    showToast({
      tone: 'success',
      title: 'Adicionado à sacola',
      description: `1x ${product.name}`,
    });
  };

  const handleAddCombo = (combo: Combo) => {
    if (previewMode || combo.items.length === 0) return;

    const resolvedItems = combo.items.map((ci) => {
      const product = products.find((p) => p.id === ci.productId && p.active && p.available);
      if (!product) return null;
      const matchedSize =
        (ci.sizeId ? product.sizes.find((s) => s.id === ci.sizeId) : undefined) ??
        product.sizes.find((s) => s.label.toLowerCase() === ci.sizeLabel.toLowerCase()) ??
        product.sizes[0];
      return {
        ci,
        product,
        sizeId: matchedSize?.id ?? 'unico',
        sizeLabel: matchedSize?.label ?? ci.sizeLabel ?? 'Padrão',
        unitPrice: matchedSize ? matchedSize.price : product.basePrice,
      };
    });

    if (resolvedItems.some((entry) => entry === null)) {
      showToast({
        tone: 'error',
        title: 'Combo indisponível no momento',
        description: 'Um ou mais itens deste combo estão pausados no cardápio.',
      });
      return;
    }

    for (const entry of resolvedItems) {
      if (!entry) continue;
      addItem({
        productId: entry.product.id,
        productName: entry.product.name,
        imageUrl: entry.product.imageUrl,
        quantity: Math.max(1, entry.ci.quantity),
        unitPrice: entry.unitPrice,
        comboId: combo.id,
        customization: {
          sizeId: entry.sizeId,
          sizeLabel: entry.sizeLabel,
          flavorIds: [entry.product.id],
          flavorNames: [entry.product.name],
          addons: [],
          removedIngredients: [],
          notes: `Combo: ${combo.title}`,
        },
      });
    }

    const savings = Math.max(0, combo.regularPrice - combo.promoPrice);
    showToast({
      tone: 'success',
      title: `Combo "${combo.title}" adicionado`,
      description:
        savings > 0
          ? `Economia estimada de ${formatCurrency(savings)} aplicada na sacola.`
          : 'Itens do combo adicionados à sacola.',
    });
  };

  const renderHeroSection = () => {
    const isCentered = settings.heroLayout === 'centered';
    return (
      <section
        key="hero"
        className="bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-900/60 border-b border-stone-200/70 dark:border-stone-800"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10">
          <div
            className={
              isCentered
                ? 'max-w-3xl mx-auto text-center space-y-5'
                : 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch'
            }
          >
            <div
              className={
                isCentered
                  ? 'flex flex-col items-center space-y-5'
                  : 'lg:col-span-6 flex flex-col justify-center space-y-5'
              }
            >
              {home.heroKicker && (
                <p className="text-xs font-semibold text-[var(--color-secondary,#DC4938)] tracking-wide">
                  {settings.storeName} · {home.heroKicker}
                </p>
              )}
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#292524] dark:text-stone-100 leading-[1.08] text-balance">
                {home.heroTitle}
              </h1>
              <p className="text-base text-[#78716C] dark:text-stone-400 leading-relaxed max-w-xl">
                {home.heroSubtitle || settings.tagline || brandConfig.description}
              </p>

              <div
                className={`flex flex-wrap items-center gap-3 pt-1 ${
                  isCentered ? 'justify-center' : ''
                }`}
              >
                <a
                  href="#cardapio"
                  onClick={(e) => {
                    if (previewMode) e.preventDefault();
                  }}
                >
                  <Button size="lg">{home.primaryCtaLabel}</Button>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(
                      categories.find((c) => c.id === 'cat-combos' && c.active)?.id ?? 'all'
                    );
                    if (!previewMode) {
                      document.getElementById('cardapio')?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-medium text-[#292524] dark:text-stone-100 hover:border-[var(--color-primary,#F97316)] transition-colors cursor-pointer"
                >
                  {home.secondaryCtaLabel}
                </button>
                <span className="text-sm text-[#78716C] dark:text-stone-400">
                  {openStatus.isOpen ? openStatus.reason : `Fechada · ${openStatus.reason}`}
                </span>
              </div>

              {settings.serviceMessage && (
                <p className="text-xs text-[#78716C] dark:text-stone-400">
                  {settings.serviceMessage}
                </p>
              )}
            </div>

            <div className={isCentered ? 'pt-4' : 'lg:col-span-6'}>
              <div className="h-full min-h-[260px] sm:min-h-[320px] max-h-[380px] rounded-2xl overflow-hidden border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900">
                <img
                  src={heroSrc}
                  alt={`Apresentação visual da ${settings.storeName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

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
    );
  };

  const renderFeaturedSection = () => {
    if (loadingCatalog || featuredHighlights.length === 0) return null;
    return (
      <section key="featured" className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-2 space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              {home.featuredTitle}
            </h2>
            {home.featuredSubtitle && (
              <p className="text-sm text-[#78716C] dark:text-stone-400 mt-1">
                {home.featuredSubtitle}
              </p>
            )}
          </div>
        </div>
        <div
          className={
            settings.cardStyle === 'horizontal'
              ? 'grid grid-cols-1 lg:grid-cols-2 gap-4'
              : 'grid grid-cols-1 md:grid-cols-3 gap-6'
          }
        >
          {featuredHighlights.map((product) => (
            <CardComponent
              key={`pop-${product.id}`}
              product={product}
              categoryName={categoryNameMap.get(product.categoryId) ?? settings.storeName}
              onSelect={handleSelectProduct}
              onQuickAdd={previewMode ? undefined : handleQuickAdd}
            />
          ))}
        </div>
      </section>
    );
  };

  const renderMenuSection = () => (
    <section key="menu" id="cardapio" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      {promotionsEnabled && (availableCombos.length > 0 || availablePromotions.length > 0) && (
        <div className="space-y-4 pb-4 border-b border-stone-200/70 dark:border-stone-800">
          {availablePromotions.length > 0 && (
            <div className="rounded-xl border border-orange-200/80 dark:border-orange-900/50 bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <Tag className="w-4 h-4 text-[var(--color-primary,#F97316)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#292524] dark:text-stone-100">
                    {availablePromotions[0].name}
                  </p>
                  {availablePromotions[0].description && (
                    <p className="text-xs text-[#78716C] dark:text-stone-400">
                      {availablePromotions[0].description}
                      {availablePromotions[0].minOrderValue > 0
                        ? ` · Pedido mínimo ${formatCurrency(availablePromotions[0].minOrderValue)}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
              {availablePromotions.length > 1 && (
                <span className="text-[11px] font-semibold text-[var(--color-secondary,#DC4938)] shrink-0">
                  +{availablePromotions.length - 1}{' '}
                  {availablePromotions.length - 1 === 1 ? 'promoção ativa' : 'promoções ativas'}
                </span>
              )}
            </div>
          )}

          {availableCombos.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                <h3 className="font-display text-xl font-bold text-[#292524] dark:text-stone-100">
                  Combos Especiais
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {availableCombos.map((combo) => {
                  const savings = Math.max(0, combo.regularPrice - combo.promoPrice);
                  return (
                    <div
                      key={combo.id}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="aspect-[16/9] bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800 relative overflow-hidden">
                          <img
                            src={
                              combo.imageUrl && isSafeAssetUrl(combo.imageUrl, false)
                                ? combo.imageUrl
                                : heroSrc
                            }
                            alt={combo.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {savings > 0 && (
                            <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--color-secondary,#DC4938)] text-white text-[11px] font-bold font-mono-tabular">
                              Economize {formatCurrency(savings)}
                            </span>
                          )}
                        </div>
                        <div className="p-4 space-y-2">
                          <h4 className="font-semibold text-base text-[#292524] dark:text-stone-100">
                            {combo.title}
                          </h4>
                          {combo.description && (
                            <p className="text-xs text-[#78716C] dark:text-stone-400 leading-relaxed">
                              {combo.description}
                            </p>
                          )}
                          <ul className="text-xs text-[#78716C] dark:text-stone-400 space-y-0.5 pt-1">
                            {combo.items.map((ci, idx) => (
                              <li key={`${combo.id}-${idx}`}>
                                {ci.quantity}x {ci.productName} ({ci.sizeLabel})
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3 border-t border-stone-100 dark:border-stone-800">
                        <div>
                          {combo.regularPrice > combo.promoPrice && (
                            <span className="block text-[11px] text-[#78716C] line-through font-mono-tabular">
                              {formatCurrency(combo.regularPrice)}
                            </span>
                          )}
                          <span className="text-base font-bold text-[#292524] dark:text-stone-100 font-mono-tabular">
                            {formatCurrency(combo.promoPrice)}
                          </span>
                        </div>
                        <Button
                          size="sm"
                          disabled={previewMode}
                          onClick={() => handleAddCombo(combo)}
                        >
                          Adicionar combo
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
            {home.menuTitle}
          </h2>
          {home.menuSubtitle && (
            <p className="text-sm text-[#78716C] dark:text-stone-400 mt-1">
              {home.menuSubtitle}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar sabor, combo ou bebida..."
              className="w-full sm:w-64 pl-9 pr-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#F97316)]/25"
            />
          </div>
          {promotionsEnabled && (
            <button
              type="button"
              onClick={() => setOnlyFeatured((v) => !v)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyFeatured
                  ? 'border-[var(--color-primary,#F97316)] bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/40 text-[var(--color-secondary,#DC4938)] dark:text-orange-300'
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
          className={
            settings.cardStyle === 'horizontal'
              ? 'grid grid-cols-1 lg:grid-cols-2 gap-4'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
          }
        >
          {filteredProducts.map((product) => (
            <motion.div key={product.id} variants={staggerItemVariants}>
              <CardComponent
                product={product}
                categoryName={categoryNameMap.get(product.categoryId) ?? 'Cardápio'}
                onSelect={handleSelectProduct}
                onQuickAdd={previewMode ? undefined : handleQuickAdd}
              />
            </motion.div>
          ))}
        </motion.div>
      )}
    </section>
  );

  const renderStorySection = () => (
    <section key="story" className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-5 min-h-[240px]">
          <img
            src={storySrc}
            alt={`Preparo e tradição da ${settings.storeName}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              {home.storyTitle || `Sobre a ${settings.storeName} & Horários`}
            </h2>
            <p className="text-sm text-[#78716C] dark:text-stone-400 leading-relaxed">
              {home.storyText}{' '}
              {settings.isDemoData &&
                'Os textos, endereços, telefones e preços exibidos nesta versão são dados demonstrativos editáveis no painel administrativo.'}
            </p>
            {settings.acceptPickup && settings.pickupInstructions && (
              <p className="text-xs text-[#78716C] dark:text-stone-400 pt-1">
                Retirada no local: {settings.pickupInstructions}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div className="space-y-2">
              <p className="font-semibold text-[#292524] dark:text-stone-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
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

            <div className="space-y-2.5">
              <p className="font-semibold text-[#292524] dark:text-stone-100 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--color-primary,#F97316)]" />
                Endereço e Contato
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400 leading-relaxed">
                {settings.address}
              </p>
              {settings.locationNote && (
                <p className="text-xs text-[#78716C] dark:text-stone-400">
                  {settings.locationNote}
                </p>
              )}
              <p className="text-xs text-[#78716C] dark:text-stone-400 flex items-center gap-1.5 font-mono-tabular">
                <Phone className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)] shrink-0" />
                {settings.phone} · WhatsApp {settings.whatsapp}
              </p>
              {settings.contactEmail && (
                <p className="text-xs text-[#78716C] dark:text-stone-400 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)] shrink-0" />
                  {settings.contactEmail}
                </p>
              )}
              {settings.instagramHandle && (
                <p className="text-xs text-[#78716C] dark:text-stone-400 flex items-center gap-1.5">
                  <AtSign className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)] shrink-0" />
                  {settings.instagramHandle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );

  const sectionMap = {
    hero: renderHeroSection,
    featured: renderFeaturedSection,
    menu: renderMenuSection,
    story: renderStorySection,
  };

  const noticeText = home.noticeEnabled ? home.noticeText : settings.operatingNotice;

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      style={scopedCssVars}
    >
      {/* Faixa promocional configurável */}
      {promotionsEnabled && home.promoBannerEnabled && home.promoBannerText && showPromoBanner && (
        <div className="bg-[var(--color-secondary,#DC4938)] text-white text-xs py-2 px-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <p className="truncate font-medium">{home.promoBannerText}</p>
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

      {/* Aviso informativo aos clientes */}
      {noticeText && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs py-2 px-4">
          <div className="max-w-6xl mx-auto flex items-center gap-2">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <p className="font-medium">{noticeText}</p>
          </div>
        </div>
      )}

      {/* Seções dinâmicas na ordem e visibilidade publicadas */}
      {orderedSections.map((section) => {
        if (!section.visible && section.id !== 'menu') return null;
        return sectionMap[section.id]?.();
      })}

      {!previewMode && (
        <ProductCustomizationModal
          product={activeProduct}
          onClose={() => setActiveProduct(null)}
        />
      )}

      {/* Barra flutuante discreta da sacola quando há itens */}
      <AnimatePresence>
        {!previewMode && totalItemsCount > 0 && !drawerOpen && !activeProduct && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={popSpringTransition}
            className="fixed bottom-4 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-md z-30"
          >
            <button
              type="button"
              onClick={openDrawer}
              className="w-full rounded-xl bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)] text-white px-4 py-3 shadow-lg flex items-center justify-between gap-4 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold truncate">
                  Ver sacola · {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-bold font-mono-tabular">{formatCurrency(subtotal)}</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function StorefrontPage() {
  const { categories, products, settings, loadingCatalog, isModuleActive } = useStore();
  return (
    <StorefrontView
      settings={settings}
      categories={categories}
      products={products}
      loadingCatalog={loadingCatalog}
      promotionsEnabled={isModuleActive('promotions')}
    />
  );
}
