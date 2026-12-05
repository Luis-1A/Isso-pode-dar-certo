import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from '../core/errors/ErrorBoundary';
import { ThemeProvider } from '../customization/themes/ThemeProvider';
import { CustomizationProvider } from '../customization/components/ComponentRegistry';
import { DefaultProductCard, HorizontalProductCard } from '../modules/products/ProductCard';
import { AuthProvider } from './providers/AuthProvider';
import { StoreProvider, useStore } from './providers/StoreProvider';
import { CartProvider } from './providers/CartProvider';
import { ToastProvider } from './providers/ToastProvider';
import { AppRouter } from './router/AppRouter';

function DynamicStorefrontCustomization() {
  const { settings } = useStore();
  const ProductCardComponent =
    settings.cardStyle === 'horizontal' ? HorizontalProductCard : DefaultProductCard;

  return (
    <CustomizationProvider components={{ ProductCard: ProductCardComponent }}>
      <AppRouter />
    </CustomizationProvider>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <StoreProvider>
                <CartProvider>
                  <DynamicStorefrontCustomization />
                </CartProvider>
              </StoreProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
