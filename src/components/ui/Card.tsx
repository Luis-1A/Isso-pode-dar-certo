import React from 'react';
import { clsx } from 'clsx';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({ padding = 'md', className, children, ...props }: CardProps) {
  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  return (
    <div
      className={clsx(
        'rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900',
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
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
  children: React.ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  const tones = {
    neutral: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300',
    success: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
    warning: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
    danger: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300',
    accent: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
