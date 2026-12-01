import React from 'react';
import { clsx } from 'clsx';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, className, id, ...props }: InputProps) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[#292524] dark:text-stone-200"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={clsx(
          'w-full min-h-10 rounded-lg border bg-white dark:bg-stone-900 px-3.5 py-2 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] disabled:bg-[#F3F4F6] disabled:cursor-not-allowed transition-colors',
          error ? 'border-[#DC2626]' : 'border-[#E7E5E4] dark:border-stone-700',
          className
        )}
        {...props}
      />
      {error && <p className="text-xs text-[#DC2626]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#78716C] dark:text-stone-400">{hint}</p>}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: Array<{ value: string; label: string }>;
}

export function Select({ label, error, hint, options, className, id, ...props }: SelectProps) {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-xs font-semibold text-[#292524] dark:text-stone-200"
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={clsx(
          'w-full min-h-10 rounded-lg border bg-white dark:bg-stone-900 px-3.5 py-2 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] disabled:bg-[#F3F4F6] disabled:cursor-not-allowed transition-colors',
          error ? 'border-[#DC2626]' : 'border-[#E7E5E4] dark:border-stone-700',
          className
        )}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-[#DC2626]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#78716C] dark:text-stone-400">{hint}</p>}
    </div>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Textarea({ label, error, hint, className, id, ...props }: TextareaProps) {
  const textareaId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={textareaId}
          className="block text-xs font-semibold text-[#292524] dark:text-stone-200"
        >
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        className={clsx(
          'w-full rounded-lg border bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316] transition-colors',
          error ? 'border-[#DC2626]' : 'border-[#E7E5E4] dark:border-stone-700',
          className
        )}
        {...props}
      />
      {error && <p className="text-xs text-[#DC2626]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#78716C] dark:text-stone-400">{hint}</p>}
    </div>
  );
}
