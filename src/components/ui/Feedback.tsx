import React from 'react';
import { clsx } from 'clsx';
import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

export function Tabs({
  items,
  activeId,
  onChange,
}: {
  items: Array<{ id: string; label: string; count?: number }>;
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F4F6] dark:bg-stone-800/90 border border-[#E7E5E4] dark:border-stone-800 overflow-x-auto max-w-full">
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]',
              active
                ? 'bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-100 shadow-xs'
                : 'text-[#78716C] dark:text-stone-400 hover:text-[#292524] dark:hover:text-stone-100'
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={clsx(
                  'font-mono-tabular text-[11px]',
                  active ? 'text-[#EA580C]' : 'text-[#78716C]'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={clsx(
        'animate-pulse rounded-lg bg-[#E7E5E4]/80 dark:bg-stone-800/80',
        className
      )}
    />
  );
}

export function LoadingState({ message = 'Carregando...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 gap-3 text-[#78716C] dark:text-stone-400">
      <Loader2 className="w-6 h-6 animate-spin text-[#F97316]" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export function Alert({
  tone = 'info',
  title,
  description,
  action,
  className,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  const styles = {
    info: 'bg-[#F3F4F6] dark:bg-stone-900 border-[#E7E5E4] dark:border-stone-800 text-[#292524] dark:text-stone-200',
    success:
      'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-[#15803D] dark:text-emerald-300',
    warning:
      'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-[#B45309] dark:text-amber-300',
    danger:
      'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-300',
  };

  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'danger' ? AlertCircle : Info;

  return (
    <div
      className={clsx(
        'rounded-xl border px-4 py-3 flex flex-wrap items-start justify-between gap-3 text-xs sm:text-sm',
        styles[tone],
        className
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Icon className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="space-y-0.5 min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          <p className="opacity-90 leading-relaxed">{description}</p>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 p-8 sm:p-10 text-center space-y-3">
      {icon && (
        <div className="mx-auto w-11 h-11 rounded-full bg-[#F3F4F6] dark:bg-stone-800 flex items-center justify-center text-[#78716C]">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[#292524] dark:text-stone-100">{title}</h3>
      <p className="text-sm text-[#78716C] dark:text-stone-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="pt-2">
          <Button size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
      <div className="p-6 space-y-5">
        <p className="text-sm text-[#78716C] dark:text-stone-300 leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            Cancelar
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-4 border-t border-[#E7E5E4] dark:border-stone-800">
      <span className="text-xs text-[#78716C] font-mono-tabular">
        Página {page} de {totalPages}
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Anterior
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
