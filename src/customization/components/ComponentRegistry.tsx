import React, { createContext, useContext } from 'react';
import type { Product } from '../../types/domain';

export interface ProductCardContractProps {
  product: Product;
  categoryName: string;
  onSelect: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
}

export interface CustomizationRegistry {
  ProductCard: React.ComponentType<ProductCardContractProps>;
}

const ComponentRegistryContext = createContext<CustomizationRegistry | null>(null);

export function CustomizationProvider({
  components,
  children,
}: {
  components: CustomizationRegistry;
  children: React.ReactNode;
}) {
  return (
    <ComponentRegistryContext.Provider value={components}>
      {children}
    </ComponentRegistryContext.Provider>
  );
}

export function useCustomComponents(): CustomizationRegistry {
  const ctx = useContext(ComponentRegistryContext);
  if (!ctx) {
    throw new Error('useCustomComponents deve ser usado dentro de CustomizationProvider');
  }
  return ctx;
}
