import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { checkoutConfig } from '../../config/checkout';
import type { CartItem, Coupon } from '../../types/domain';
import { buildCartItemKey } from '../../utils/pricing';

interface CartContextValue {
  items: CartItem[];
  drawerOpen: boolean;
  editingItem: CartItem | null;
  appliedCoupon: Coupon | null;
  totalItemsCount: number;
  subtotal: number;
  lastAddedAt: number;
  lastAddedProductId: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  openItemEditor: (item: CartItem) => void;
  closeItemEditor: () => void;
  addItem: (item: Omit<CartItem, 'itemKey'>) => void;
  updateItemCustomization: (oldItemKey: string, updated: Omit<CartItem, 'itemKey'>) => void;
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
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [lastAddedAt, setLastAddedAt] = useState(0);
  const [lastAddedProductId, setLastAddedProductId] = useState<string | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(checkoutConfig.cartStorageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const triggerAddedFeedback = useCallback((productId: string) => {
    setLastAddedAt(Date.now());
    setLastAddedProductId(productId);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setLastAddedProductId(null);
      addedTimerRef.current = null;
    }, 1700);
  }, []);

  const totalItemsCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = Number(
    items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0).toFixed(2)
  );

  const buildItemWithKey = (input: Omit<CartItem, 'itemKey'>): CartItem => {
    const itemKey = buildCartItemKey(
      input.productId,
      input.customization.sizeId,
      input.customization.flavorIds,
      input.customization.addons,
      input.customization.removedIngredients,
      input.customization.notes
    );
    return { ...input, itemKey };
  };

  const addItem = (input: Omit<CartItem, 'itemKey'>) => {
    const built = buildItemWithKey(input);
    setItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.itemKey === built.itemKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: Math.min(50, updated[existingIndex].quantity + built.quantity),
        };
        return updated;
      }
      return [...prev, built];
    });
    triggerAddedFeedback(input.productId);
  };

  const updateItemCustomization = (oldItemKey: string, input: Omit<CartItem, 'itemKey'>) => {
    const built = buildItemWithKey(input);
    setItems((prev) => {
      const filtered = prev.filter((i) => i.itemKey !== oldItemKey);
      const existingIndex = filtered.findIndex((i) => i.itemKey === built.itemKey);
      if (existingIndex > -1) {
        const updated = [...filtered];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: Math.min(50, updated[existingIndex].quantity + built.quantity),
        };
        return updated;
      }
      const oldIndex = prev.findIndex((i) => i.itemKey === oldItemKey);
      if (oldIndex === -1) return [...filtered, built];
      const next = [...filtered];
      next.splice(Math.min(oldIndex, next.length), 0, built);
      return next;
    });
    setEditingItem(null);
    triggerAddedFeedback(input.productId);
  };

  const updateQuantity = (itemKey: string, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((i) => i.itemKey !== itemKey);
      }
      return prev.map((i) => (i.itemKey === itemKey ? { ...i, quantity: Math.min(50, quantity) } : i));
    });
  };

  const removeItem = (itemKey: string) => {
    setItems((prev) => prev.filter((i) => i.itemKey !== itemKey));
  };

  const clearCart = () => {
    setItems([]);
    setAppliedCoupon(null);
    setEditingItem(null);
  };

  return (
    <CartContext.Provider
      value={{
        items,
        drawerOpen,
        editingItem,
        appliedCoupon,
        totalItemsCount,
        subtotal,
        lastAddedAt,
        lastAddedProductId,
        openDrawer: () => setDrawerOpen(true),
        closeDrawer: () => setDrawerOpen(false),
        openItemEditor: (item) => {
          setDrawerOpen(false);
          setEditingItem(item);
        },
        closeItemEditor: () => setEditingItem(null),
        addItem,
        updateItemCustomization,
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
