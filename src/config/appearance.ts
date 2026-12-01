export interface AppearanceConfig {
  themeMode: 'light' | 'dark';
  tokens: {
    primary: string;
    primaryHover: string;
    secondary: string;
    cream: string;
    background: string;
    surface: string;
    surfaceMuted: string;
    text: string;
    muted: string;
    border: string;
    success: string;
    warning: string;
    danger: string;
  };
  fonts: {
    display: string;
    body: string;
    mono: string;
  };
  layout: {
    headerVariant: 'minimal' | 'editorial';
    productCardVariant: 'vertical' | 'horizontal';
    borderRadius: 'md' | 'lg';
  };
  motion: {
    enabled: boolean;
    speed: 'snappy' | 'calm';
  };
}

export const appearanceConfig: AppearanceConfig = {
  themeMode: 'light',
  tokens: {
    primary: '#F97316',
    primaryHover: '#EA580C',
    secondary: '#DC4938',
    cream: '#FFF7ED',
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceMuted: '#FFF7ED',
    text: '#292524',
    muted: '#78716C',
    border: 'rgba(41, 37, 36, 0.1)',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC4938',
  },
  fonts: {
    display: "'Fraunces', Georgia, serif",
    body: "'Plus Jakarta Sans', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  layout: {
    headerVariant: 'minimal',
    productCardVariant: 'vertical',
    borderRadius: 'lg',
  },
  motion: {
    enabled: true,
    speed: 'snappy',
  },
};
