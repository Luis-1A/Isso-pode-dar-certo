import React, { createContext, useContext, useEffect, useState } from 'react';
import { appearanceConfig } from '../../config/appearance';

interface ThemeContextValue {
  themeMode: 'light' | 'dark';
  primaryColor: string;
  secondaryColor: string;
  toggleTheme: () => void;
  setBrandColors: (primary: string, secondary: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(appearanceConfig.themeMode);
  const [primaryColor, setPrimaryColor] = useState(appearanceConfig.tokens.primary);
  const [secondaryColor, setSecondaryColor] = useState(appearanceConfig.tokens.secondary);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--color-primary', primaryColor);
    root.style.setProperty('--color-secondary', secondaryColor);
  }, [themeMode, primaryColor, secondaryColor]);

  const toggleTheme = () => setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  const setBrandColors = (primary: string, secondary: string) => {
    if (primary) setPrimaryColor(primary);
    if (secondary) setSecondaryColor(secondary);
  };

  return (
    <ThemeContext.Provider
      value={{ themeMode, primaryColor, secondaryColor, toggleTheme, setBrandColors }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme deve ser usado dentro de ThemeProvider');
  return ctx;
}
