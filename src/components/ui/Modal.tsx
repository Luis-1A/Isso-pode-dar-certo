import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { drawerSlideVariants, modalScaleVariants } from '../../customization/animations/presets';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  dismissible = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  dismissible?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open || !dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissible]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={dismissible ? onClose : undefined}
            className="fixed inset-0 bg-stone-950/45"
          />
          <motion.div
            variants={modalScaleVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="dialog"
            aria-modal="true"
            className={`relative z-10 w-full ${maxWidthClass} rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 shadow-lg overflow-hidden my-auto max-h-[90vh] flex flex-col`}
          >
            {title && (
              <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#E7E5E4] dark:border-stone-800 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100 truncate">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5 truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
                {dismissible && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-2 -mr-1.5 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F3F4F6] dark:hover:bg-stone-800 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                    aria-label="Fechar janela"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            <div className="overflow-y-auto flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  side = 'right',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'left' | 'right';
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isLeft = side === 'left';

  return (
    <AnimatePresence>
      {open && (
        <div className={`fixed inset-0 z-50 flex ${isLeft ? 'justify-start' : 'justify-end'}`}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-stone-950/45"
          />
          <motion.aside
            variants={
              isLeft
                ? {
                    initial: { x: '-100%' },
                    animate: { x: 0, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } },
                    exit: { x: '-100%', transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] } },
                  }
                : drawerSlideVariants
            }
            initial="initial"
            animate="animate"
            exit="exit"
            role="dialog"
            aria-modal="true"
            className={`relative z-10 w-full max-w-[280px] sm:max-w-md bg-white dark:bg-stone-900 h-full flex flex-col ${
              isLeft ? 'border-r' : 'border-l'
            } border-[#E7E5E4] dark:border-stone-800 shadow-lg`}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 shrink-0">
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="p-2 -mr-1.5 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F3F4F6] dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                aria-label="Fechar painel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto flex flex-col">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
