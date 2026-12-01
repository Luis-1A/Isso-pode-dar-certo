import React, { createContext, useContext, useEffect, useState } from 'react';
import { checkoutConfig } from '../../config/checkout';
import type { CartItem, Coupon } from '../../types/domain';
import { buildCartItemKey } from '../../utils/pricing';

interface CartContextValue {
  items: CartItem[];
  drawerOpen: boolean;
  appliedCoupon: Coupon | null;
  totalItemsCount: number;
  subtotal: number;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (item: Omit<CartItem, 'itemKey'>) => void;
  updateQuantity: (itemKey: string, quantity: number) => void;
  removeItem: (itemKey: string) => void;
  clearCart: () => void;
  setAppliedCoupon: (coupon: Coupon | null) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(checkoutConfig.cartStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadInitialCart);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(checkoutConfig.cartStorageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const totalItemsCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = Number(
    items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0).toFixed(2)
  );

  const addItem = (input: Omit<CartItem, 'itemKey'>) => {
    const itemKey = buildCartItemKey(
      input.productId,
      input.customization.sizeId,
      input.customization.flavorIds,
      input.customization.addons,
      input.customization.removedIngredients,
      input.customization.notes
    );

    setItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.itemKey === itemKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + input.quantity,
        };
        return updated;
      }
      return [...prev, { ...input, itemKey }];
    });
  };

  const updateQuantity = (itemKey: string, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((i) => i.itemKey !== itemKey);
      }
      return prev.map((i) => (i.itemKey === itemKey ? { ...i, quantity } : i));
    });
  };

  const removeItem = (itemKey: string) => {
    setItems((prev) => prev.filter((i) => i.itemKey !== itemKey));
  };

  const clearCart = () => {
    setItems([]);
    setAppliedCoupon(null);
  };

  return (
    <CartContext.Provider
      value={{
        items,
        drawerOpen,
        appliedCoupon,
        totalItemsCount,
        subtotal,
        openDrawer: () => setDrawerOpen(true),
        closeDrawer: () => setDrawerOpen(false),
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        setAppliedCoupon,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart deve ser usado dentro de CartProvider');
  return ctx;
}
