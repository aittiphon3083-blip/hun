import React from 'react';
import { ArrowDownRight, ArrowUpRight, Bell, X } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastBannerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="assertive"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-96 z-50 flex flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => {
        const borderClass =
          toast.variant === 'up'
            ? 'border-emerald-500/60 bg-[#0F1F1A]/95'
            : toast.variant === 'down'
            ? 'border-rose-500/60 bg-[#1F1216]/95'
            : toast.variant === 'warning'
            ? 'border-amber-500/60 bg-[#1F1A0F]/95'
            : 'border-sky-500/60 bg-[#111827]/95';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-2xl backdrop-blur-md transition-all ${borderClass}`}
          >
            <div className="mt-0.5 shrink-0">
              {toast.variant === 'up' ? (
                <ArrowUpRight className="h-5 w-5 text-emerald-400" />
              ) : toast.variant === 'down' ? (
                <ArrowDownRight className="h-5 w-5 text-rose-400" />
              ) : (
                <Bell className="h-5 w-5 text-sky-400" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">
                {toast.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="ปิดการแจ้งเตือน"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
