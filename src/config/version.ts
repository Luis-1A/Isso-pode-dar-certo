export const VERSION_INFO = {
  BASE_VERSION: import.meta.env.VITE_BASE_VERSION || '1.0.0',
  CLIENT_VERSION: import.meta.env.VITE_CLIENT_VERSION || '1.0.0',
  CLIENT_ID: 'pizza-suas',
  RELEASE_DATE: '2026-11-30',
} as const;
