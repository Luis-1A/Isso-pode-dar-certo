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
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed';

  const variants = {
    primary: 'bg-[var(--color-primary,#F97316)] text-white hover:opacity-90',
    secondary: 'bg-[var(--color-secondary,#DC4938)] text-white hover:opacity-90',
    outline:
      'border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-100 hover:bg-[#FFF7ED] dark:hover:bg-stone-800',
    ghost: 'text-[#292524] dark:text-stone-300 hover:bg-[#FFF7ED] dark:hover:bg-stone-800',
    danger: 'bg-[#DC4938] text-white hover:bg-red-700',
  };

  const sizes = {
    sm: 'text-xs px-3 py-2 min-h-9',
    md: 'text-sm px-4 py-2 min-h-10',
    lg: 'text-sm px-5 py-2.5 min-h-11',
  };

  return (
    <button
      disabled={disabled || loading}
      className={clsx(base, variants[variant], sizes[size], className)}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      {children}
    </button>
  );
}
