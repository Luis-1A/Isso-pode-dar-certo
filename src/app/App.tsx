import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from '../core/errors/ErrorBoundary';
import { ThemeProvider } from '../customization/themes/ThemeProvider';
import { CustomizationProvider } from '../customization/components/ComponentRegistry';
import { appearanceConfig } from '../config/appearance';
import { DefaultProductCard, HorizontalProductCard } from '../modules/products/ProductCard';
import { AuthProvider } from './providers/AuthProvider';
import { StoreProvider } from './providers/StoreProvider';
import { CartProvider } from './providers/CartProvider';
import { ToastProvider } from './providers/ToastProvider';
import { AppRouter } from './router/AppRouter';

export function App() {
  const ProductCardComponent =
    appearanceConfig.layout.productCardVariant === 'horizontal'
      ? HorizontalProductCard
      : DefaultProductCard;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <StoreProvider>
                <CartProvider>
                  <CustomizationProvider components={{ ProductCard: ProductCardComponent }}>
                    <AppRouter />
                  </CustomizationProvider>
                </CartProvider>
              </StoreProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
