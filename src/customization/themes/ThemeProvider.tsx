import React, { createContext, useContext, useEffect, useState } from 'react';
import { appearanceConfig } from '../../config/appearance';
import { getThemePreset } from '../../config/siteCustomization';
import type { SiteThemeId } from '../../types/domain';

export interface BrandTokensInput {
  primaryColor: string;
  secondaryColor: string;
  themeId?: SiteThemeId;
}

export function darkenHexColor(hex: string, factor = 0.85): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return '#EA580C';
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function buildCustomizationCssVars(tokens: BrandTokensInput): Record<string, string> {
  const preset = getThemePreset(tokens.themeId);
  const primary = tokens.primaryColor || preset.primaryColor;
  const secondary = tokens.secondaryColor || preset.secondaryColor;
  return {
    '--color-primary': primary,
    '--color-primary-hover': darkenHexColor(primary, 0.86),
    '--color-secondary': secondary,
    '--color-cream': preset.heroBackground,
  };
}

interface ThemeContextValue {
  themeMode: 'light' | 'dark';
  primaryColor: string;
  secondaryColor: string;
  themeId: SiteThemeId;
  toggleTheme: () => void;
  setBrandColors: (primary: string, secondary: string) => void;
  applyCustomizationTokens: (tokens: BrandTokensInput) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(appearanceConfig.themeMode);
  const [primaryColor, setPrimaryColor] = useState(appearanceConfig.tokens.primary);
  const [secondaryColor, setSecondaryColor] = useState(appearanceConfig.tokens.secondary);
  const [themeId, setThemeId] = useState<SiteThemeId>('forno_classico');

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const vars = buildCustomizationCssVars({ primaryColor, secondaryColor, themeId });
    Object.entries(vars).forEach(([key, val]) => {
      root.style.setProperty(key, val);
    });
  }, [themeMode, primaryColor, secondaryColor, themeId]);

  const toggleTheme = () => setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  const setBrandColors = (primary: string, secondary: string) => {
    if (primary) setPrimaryColor(primary);
    if (secondary) setSecondaryColor(secondary);
  };
  const applyCustomizationTokens = (tokens: BrandTokensInput) => {
    if (tokens.primaryColor) setPrimaryColor(tokens.primaryColor);
    if (tokens.secondaryColor) setSecondaryColor(tokens.secondaryColor);
    if (tokens.themeId) setThemeId(tokens.themeId);
  };

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        primaryColor,
        secondaryColor,
        themeId,
        toggleTheme,
        setBrandColors,
        applyCustomizationTokens,
      }}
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
