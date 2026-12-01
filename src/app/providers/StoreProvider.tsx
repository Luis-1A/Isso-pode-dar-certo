import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { featuresConfig, type FeaturesConfig } from '../../config/features';
import { businessConfig } from '../../config/business';
import { evaluateModuleRegistry } from '../../core/modules/registry';
import { productsService } from '../../services/products/productsService';
import { settingsService } from '../../services/settings/settingsService';
import { useTheme } from '../../customization/themes/ThemeProvider';
import type { Category, Product, StoreSettings } from '../../types/domain';
import type { ModuleDiagnostic, ModuleId } from '../../types/modules';
import { SEED_CATEGORIES, SEED_PRODUCTS } from '../../services/seed/initialCatalog';

interface StoreContextValue {
  categories: Category[];
  products: Product[];
  settings: StoreSettings;
  features: FeaturesConfig;
  moduleDiagnostics: Record<ModuleId, ModuleDiagnostic>;
  isModuleActive: (moduleId: ModuleId) => boolean;
  setLocalFeaturePreview: (key: keyof FeaturesConfig, value: boolean) => void;
  loadingCatalog: boolean;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>(SEED_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [settings, setSettings] = useState<StoreSettings>(businessConfig);
  const [features, setFeatures] = useState<FeaturesConfig>(featuresConfig);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const { setBrandColors } = useTheme();

  useEffect(() => {
    const unsubCats = productsService.subscribeCategories((cats) => {
      setCategories(cats);
    });
    const unsubProds = productsService.subscribeProducts((prods) => {
      setProducts(prods);
      setLoadingCatalog(false);
    });
    const unsubSettings = settingsService.subscribePublicSettings((s) => {
      setSettings(s);
      if (s.primaryColor && s.secondaryColor) {
        setBrandColors(s.primaryColor, s.secondaryColor);
      }
    });

    return () => {
      unsubCats();
      unsubProds();
      unsubSettings();
    };
  }, []);

  const moduleDiagnostics = useMemo(() => evaluateModuleRegistry(features), [features]);

  const isModuleActive = (moduleId: ModuleId) => Boolean(moduleDiagnostics[moduleId]?.active);

  const setLocalFeaturePreview = (key: keyof FeaturesConfig, value: boolean) => {
    setFeatures((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <StoreContext.Provider
      value={{
        categories,
        products,
        settings,
        features,
        moduleDiagnostics,
        isModuleActive,
        setLocalFeaturePreview,
        loadingCatalog,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore deve ser usado dentro de StoreProvider');
  return ctx;
}
