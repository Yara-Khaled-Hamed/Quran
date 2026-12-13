import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { ConfirmDialogState } from '../types';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'sm:max-w-lg',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} bg-white dark:bg-[#131f1b] text-slate-900 dark:text-slate-100 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-emerald-900/50 max-h-[92dvh] flex flex-col overflow-hidden animate-sheet-up`}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-2 sm:pt-4 pb-3 border-b border-slate-100 dark:border-emerald-900/40 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-emerald-900 dark:text-emerald-300 leading-snug">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] -ml-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-emerald-950/60 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 sm:px-5 py-4 flex-1 overscroll-contain">{children}</div>

        {footer && (
          <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-emerald-900/40 bg-slate-50/90 dark:bg-[#0f1916]/95 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface ConfirmSheetProps {
  state: ConfirmDialogState | null;
  onClose: () => void;
}

export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({ state, onClose }) => {
  if (!state) return null;
  return (
    <BottomSheet
      open={Boolean(state)}
      onClose={onClose}
      title={state.title}
      maxWidthClass="sm:max-w-md"
      footer={
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => {
              const fn = state.onConfirm;
              onClose();
              fn();
            }}
            className={`flex-1 min-h-[48px] rounded-xl font-bold text-sm text-white transition-transform active:scale-[0.98] cursor-pointer ${
              state.danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            {state.confirmLabel || 'تأكيد'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl font-bold text-sm border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
          >
            {state.cancelLabel || 'إلغاء'}
          </button>
        </div>
      }
    >
      <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
        {state.message}
      </p>
    </BottomSheet>
  );
};
