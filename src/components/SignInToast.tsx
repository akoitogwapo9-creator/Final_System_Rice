import React, { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';

interface SignInToastProps {
  isOpen: boolean;
  name?: string;
  role?: string;
  station?: string;
  onDismiss: () => void;
  autoDismissMs?: number;
}

export const SignInToast: React.FC<SignInToastProps> = ({
  isOpen,
  name,
  role = 'Central Admin',
  station = 'Central Office',
  onDismiss,
  autoDismissMs = 2000
}) => {
  const [isExiting, setIsExiting] = useState(false);
  const shownName = name?.trim() || role;

  useEffect(() => {
    if (!isOpen) {
      setIsExiting(false);
      return;
    }

    // Schedule dismiss after autoDismissMs (2000ms)
    const exitTimer = setTimeout(() => {
      setIsExiting(true);
    }, Math.max(1600, autoDismissMs - 350));

    const dismissTimer = setTimeout(() => {
      onDismiss();
      setIsExiting(false);
    }, autoDismissMs);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(dismissTimer);
    };
  }, [isOpen, autoDismissMs, onDismiss]);

  if (!isOpen) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-[100] transition-all duration-300 ${
        isExiting
          ? "pointer-events-none opacity-0 translate-y-4 scale-95"
          : 'pointer-events-auto opacity-100 translate-y-0 scale-100 animate-in fade-in slide-in-from-bottom-4 duration-300'
      }`}
    >
      <div className="flex max-w-[90vw] items-center gap-3 rounded-lg border border-emerald-300 bg-white px-4 py-3 text-gov-ink shadow-lg">
        <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-gov-green" />
        <p className="min-w-0 text-sm"><strong className="block truncate">Signed in as {shownName}</strong><span className="block truncate text-gov-muted">{role}, {station}</span></p>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={() => {
            setIsExiting(true);
            setTimeout(onDismiss, 200);
          }}
          className="p-1 text-gov-muted hover:bg-gov-canvas rounded-lg shrink-0 cursor-pointer"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
