import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  X,
  XCircle,
} from 'lucide-react';

export function VeloraMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="8" fill="#A61C24" />
      <path d="M9 11L18 27L27 11" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.2 11L18 18.2L21.8 11" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Zero-pill unboxed semantic status label with icon + text */
export function StatusLabel({
  status,
}: {
  status: 'Approved' | 'Pending' | 'Rejected' | 'Active' | 'Inactive' | 'active' | 'inactive' | 'suspended' | string;
}) {
  const s = status.toLowerCase();
  if (s === 'approved' || s === 'active' || s === 'success') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] dark:text-[#4ADE80] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (s === 'pending' || s === 'warning' || s === 'duplicate_blocked' || s === 'timeout') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] dark:text-[#FBBF24] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (s === 'rejected' || s === 'failed' || s === 'locked' || s === 'suspended') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] dark:text-[#F87171] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6472] dark:text-[#9AA4B2] whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const maxWidth =
    size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : size === 'xl' ? 'max-w-5xl' : 'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg shadow-xl overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E2E6EC] dark:border-[#2B323D]">
          <div>
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F1F5F9]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#5B6472] dark:text-[#9AA4B2]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#5B6472] hover:text-[#111827] hover:bg-[#F3F4F6] dark:text-[#9AA4B2] dark:hover:text-[#F1F5F9] dark:hover:bg-[#222832] transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
  loading = false,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${destructive ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#B45309] dark:text-[#FBBF24]'}`} />
        <p className="text-sm text-[#374151] dark:text-[#CBD5E1] leading-relaxed">{message}</p>
      </div>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium rounded-md border border-[#E2E6EC] dark:border-[#2B323D] text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          className={`px-4 py-2 text-xs font-medium rounded-md text-white transition-colors whitespace-nowrap disabled:opacity-60 ${
            destructive
              ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
              : 'bg-[#A61C24] hover:bg-[#88161D]'
          }`}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
}

export function ToastContainer({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
          ) : t.type === 'error' ? (
            <XCircle className="w-4 h-4 text-[#B91C1C] dark:text-[#F87171] shrink-0" />
          ) : t.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#5B6472] dark:text-[#9AA4B2] shrink-0" />
          );

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 px-4 py-3 bg-white dark:bg-[#161B22] border border-[#E2E6EC] dark:border-[#2B323D] rounded-lg shadow-lg text-xs text-[#111827] dark:text-[#F1F5F9]"
            role="status"
          >
            {icon}
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-[#5B6472] hover:text-[#111827] dark:text-[#9AA4B2] dark:hover:text-[#F1F5F9]"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function SkeletonRows({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="border-b border-[#EEF0F4] dark:border-[#232A35]">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={cIdx} className="px-3 py-3">
              <div className="h-3.5 bg-[#E5E7EB] dark:bg-[#232A35] rounded animate-pulse" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center border border-dashed border-[#D6DBE3] dark:border-[#2B323D] rounded-lg bg-[#FAFBFC] dark:bg-[#11161D]">
      <p className="text-sm font-medium text-[#111827] dark:text-[#F1F5F9]">{title}</p>
      <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9AA4B2] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export const inputCls =
  'w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-[#0D1117] border border-[#D6DBE3] dark:border-[#2B323D] text-[#111827] dark:text-[#F1F5F9] placeholder-[#8A94A3] focus:border-[#A61C24] dark:focus:border-[#E04F58] transition-colors disabled:opacity-60 disabled:bg-[#F3F4F6] dark:disabled:bg-[#161B22]';

export const labelCls =
  'block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#A61C24] hover:bg-[#88161D] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D6DBE3] dark:border-[#2B323D] bg-white dark:bg-[#161B22] text-[#111827] dark:text-[#F1F5F9] hover:bg-[#F3F4F6] dark:hover:bg-[#222832] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer';

export const btnDangerCls =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer';
