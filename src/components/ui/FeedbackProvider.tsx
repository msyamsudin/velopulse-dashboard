'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X, XCircle } from 'lucide-react';
import { useI18n } from '@/i18n';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';
export type ConfirmTone = 'default' | 'danger';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** Berbagi id menggantikan toast dengan id yang sama, misalnya status yang berubah. */
  id?: string;
  message: string;
  tone?: ToastTone;
  /** 0 keeps the toast until the user dismisses it. */
  duration?: number;
  action?: ToastAction;
  onDismiss?: () => void;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

interface FeedbackContextValue {
  toast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

interface ToastItem extends Required<Pick<ToastOptions, 'message' | 'tone' | 'duration'>> {
  id: string;
  action?: ToastAction;
  onDismiss?: () => void;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

type IconComponent = ComponentType<{ size?: number; className?: string }>;

const DEFAULT_TOAST_DURATION_MS = 4_500;
const MAX_VISIBLE_TOASTS = 4;

// Portal hanya boleh dirender di klien agar hidrasi SSR tidak berbeda.
const subscribeNoop = () => () => {};
const getClientPortalSnapshot = () => true;
const getServerPortalSnapshot = () => false;

const TOAST_TONE: Record<ToastTone, {
  icon: IconComponent;
  iconClass: string;
  borderClass: string;
  barClass: string;
  glowClass: string;
}> = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-vp-accent',
    borderClass: 'border-vp-accent/35',
    barClass: 'bg-vp-accent',
    glowClass: 'bg-vp-accent/10',
  },
  danger: {
    icon: XCircle,
    iconClass: 'text-vp-danger',
    borderClass: 'border-vp-danger/40',
    barClass: 'bg-vp-danger',
    glowClass: 'bg-vp-danger/10',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-vp-warning',
    borderClass: 'border-vp-warning/40',
    barClass: 'bg-vp-warning',
    glowClass: 'bg-vp-warning/10',
  },
  info: {
    icon: Info,
    iconClass: 'text-vp-info',
    borderClass: 'border-vp-info/40',
    barClass: 'bg-vp-info',
    glowClass: 'bg-vp-info/10',
  },
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const ToastCard = ({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) => {
  const { t } = useI18n();
  const meta = TOAST_TONE[item.tone];
  const Icon = meta.icon;

  const dismiss = useCallback(() => {
    item.onDismiss?.();
    onDismiss(item.id);
  }, [item, onDismiss]);

  useEffect(() => {
    if (item.duration <= 0) return;
    const timer = setTimeout(dismiss, item.duration);
    return () => clearTimeout(timer);
  }, [item.duration, dismiss]);

  const handleAction = () => {
    item.action?.onClick();
    dismiss();
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40, y: 10, scale: 0.94 }}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      role={item.tone === 'danger' ? 'alert' : 'status'}
      className={`pointer-events-auto relative overflow-hidden rounded-lg border ${meta.borderClass} bg-vp-surface-raised/95 shadow-[0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md`}
    >
      <span aria-hidden="true" className={`pointer-events-none absolute -left-8 -top-8 h-24 w-24 rounded-full blur-2xl ${meta.glowClass}`} />
      <div className="relative flex items-start gap-3 px-3.5 py-3">
        <Icon size={16} className={`mt-0.5 shrink-0 ${meta.iconClass}`} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium leading-relaxed text-vp-text">{item.message}</p>
          {item.action && (
            <button
              type="button"
              onClick={handleAction}
              className={`vp-focus-ring mt-2 rounded-md border px-2 py-1 text-[10px] font-mono uppercase tracking-[0.12em] transition-colors ${meta.borderClass} ${meta.iconClass} hover:bg-vp-text/5`}
            >
              {item.action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('Close')}
          className="vp-focus-ring shrink-0 rounded p-1 text-vp-muted transition-colors hover:bg-vp-text/5 hover:text-vp-text"
        >
          <X size={13} />
        </button>
      </div>
      {item.duration > 0 && (
        <motion.span
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: item.duration / 1000, ease: 'linear' }}
          className={`absolute bottom-0 left-0 h-0.5 w-full origin-left ${meta.barClass}`}
        />
      )}
    </motion.div>
  );
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const confirmRef = useRef<ConfirmRequest | null>(null);
  const toastCounter = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(item => item.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    if (!options.id) toastCounter.current += 1;
    const item: ToastItem = {
      id: options.id ?? `vp-toast-${toastCounter.current}`,
      message: options.message,
      tone: options.tone ?? 'info',
      duration: options.duration ?? DEFAULT_TOAST_DURATION_MS,
      action: options.action,
      onDismiss: options.onDismiss,
    };
    setToasts(prev => {
      const withoutSame = options.id ? prev.filter(entry => entry.id !== item.id) : prev;
      return [...withoutSame, item].slice(-MAX_VISIBLE_TOASTS);
    });
    return item.id;
  }, []);

  const settleConfirm = useCallback((value: boolean) => {
    const current = confirmRef.current;
    if (!current) return;
    confirmRef.current = null;
    current.resolve(value);
    setConfirmRequest(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => {
    if (confirmRef.current) {
      confirmRef.current.resolve(false);
    }
    const request: ConfirmRequest = { ...options, resolve };
    confirmRef.current = request;
    setConfirmRequest(request);
  }), []);

  useEffect(() => {
    if (!confirmRequest) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settleConfirm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmRequest, settleConfirm]);

  const value = useMemo<FeedbackContextValue>(
    () => ({ toast, dismissToast, confirm }),
    [toast, dismissToast, confirm]
  );

  const confirmTone = confirmRequest?.tone ?? 'default';
  const confirmIsDanger = confirmTone === 'danger';

  const canUsePortal = useSyncExternalStore(
    subscribeNoop,
    getClientPortalSnapshot,
    getServerPortalSnapshot
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {canUsePortal && createPortal(
        <>
          <div
            aria-live="polite"
            className="pointer-events-none fixed bottom-4 right-4 z-[200] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 sm:bottom-6 sm:right-6"
          >
            <AnimatePresence initial={false}>
              {toasts.map(item => (
                <ToastCard key={item.id} item={item} onDismiss={dismissToast} />
              ))}
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {confirmRequest && (
              <motion.div
                key="vp-confirm-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onMouseDown={event => {
                  if (event.target === event.currentTarget) settleConfirm(false);
                }}
                className="fixed inset-0 z-[210] flex items-center justify-center bg-vp-bg/80 p-4 backdrop-blur-md"
              >
                <motion.div
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="vp-confirm-title"
                  aria-describedby="vp-confirm-message"
                  initial={{ opacity: 0, y: 18, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="vp-panel-raised relative w-full max-w-md overflow-hidden p-0 shadow-[0_24px_70px_rgba(0,0,0,0.6)]"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-px ${confirmIsDanger ? 'bg-vp-danger/60' : 'bg-vp-accent/50'}`}
                  />
                  <div className="flex items-start gap-3 border-b border-vp-border px-5 py-4">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        confirmIsDanger
                          ? 'border-vp-danger/30 bg-vp-danger/10 text-vp-danger'
                          : 'border-vp-accent/25 bg-vp-accent/10 text-vp-accent'
                      }`}
                    >
                      {confirmIsDanger ? <AlertTriangle size={17} /> : <ShieldAlert size={17} />}
                    </span>
                    <div className="min-w-0 self-center">
                      <h2 id="vp-confirm-title" className="text-base font-semibold tracking-normal text-vp-text">
                        {confirmRequest.title ?? t('Confirm action')}
                      </h2>
                    </div>
                  </div>

                  <p id="vp-confirm-message" className="px-5 py-4 text-sm leading-relaxed text-vp-text/85">
                    {confirmRequest.message}
                  </p>

                  <div className="flex flex-col-reverse gap-2 border-t border-vp-border bg-vp-bg/30 px-5 py-4 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      autoFocus
                      onClick={() => settleConfirm(false)}
                      className="vp-button vp-focus-ring min-h-10"
                    >
                      {confirmRequest.cancelLabel ?? t('Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => settleConfirm(true)}
                      className={`vp-button vp-focus-ring min-h-10 ${confirmIsDanger ? 'vp-button-danger' : 'vp-button-primary'}`}
                    >
                      {confirmRequest.confirmLabel ?? t('Confirm')}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>,
        document.body
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error('useFeedback must be used within FeedbackProvider');
  return context;
}
