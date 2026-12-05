import React from 'react';
import { Loader2 } from 'lucide-react';
import { clsx } from 'clsx';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary,#F97316)] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

  const variants = {
    primary: 'bg-[var(--color-primary,#F97316)] text-white hover:bg-[var(--color-primary-hover,#EA580C)]',
    secondary: 'bg-[var(--color-secondary,#DC4938)] text-white hover:opacity-90',
    outline:
      'border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-100 hover:bg-[#F3F4F6] dark:hover:bg-stone-800',
    ghost:
      'text-[#292524] dark:text-stone-300 hover:bg-[#F3F4F6] dark:hover:bg-stone-800',
    danger: 'bg-[#DC2626] text-white hover:bg-[#B91C1C]',
  };

  const sizes = {
    sm: 'text-xs px-3 py-1.5 min-h-9',
    md: 'text-sm px-4 py-2 min-h-10',
    lg: 'text-sm px-5 py-2.5 min-h-11',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={clsx(base, variants[variant], sizes[size], className)}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      {children}
    </button>
  );
}
