import React from 'react';
import { clsx } from 'clsx';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({ padding = 'md', className, children, ...props }: CardProps) {
  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-7',
  };

  return (
    <div
      className={clsx(
        'rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900',
        paddings[padding],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface BadgeProps {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent' | 'info';
  children: React.ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  const tones = {
    neutral:
      'bg-[#F3F4F6] dark:bg-stone-800 text-[#78716C] dark:text-stone-300 border border-[#E7E5E4] dark:border-stone-700',
    success:
      'bg-emerald-50 dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900',
    warning:
      'bg-amber-50 dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 border border-amber-200/80 dark:border-amber-900',
    danger:
      'bg-red-50 dark:bg-red-950/60 text-[#DC2626] dark:text-red-300 border border-red-200/80 dark:border-red-900',
    accent:
      'bg-orange-50 dark:bg-orange-950/60 text-[#EA580C] dark:text-orange-300 border border-orange-200/80 dark:border-orange-900',
    info:
      'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-900',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
