import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Modal({ open, onClose, title, description, children, footer, size = "md" }: {
  open: boolean; onClose: () => void; title: string; description?: string; children?: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg";
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const first = panel.current?.querySelector<HTMLElement>("input, textarea, select, button:not([data-close])");
    (first ?? panel.current)?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  const width = size === "sm" ? "max-w-md" : size === "lg" ? "max-w-3xl" : "max-w-xl";
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-navy/50 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`relative w-full ${width} max-h-[92vh] overflow-y-auto rounded-t-2xl bg-white shadow-pop sm:rounded-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
          </div>
          <button data-close className="btn-icon -mr-2" onClick={onClose} aria-label="Close dialog"><X className="h-5 w-5" /></button>
        </div>
        {children && <div className="px-6 py-5">{children}</div>}
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Confirmation for destructive / irreversible actions. Optionally collects a reason.
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = "Confirm", tone = "primary", busy, reason }: {
  open: boolean; onClose: () => void; onConfirm: (reason: string) => void | Promise<void>; title: string; message: ReactNode;
  confirmLabel?: string; tone?: "primary" | "danger" | "success"; busy?: boolean;
  reason?: { label: string; required?: boolean; minLength?: number; placeholder?: string };
}) {
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (open) {
      setText("");
      setTouched(false);
    }
  }, [open]);
  const min = reason?.minLength ?? (reason?.required ? 3 : 0);
  const invalid = !!reason && (reason.required || text.length > 0) && text.trim().length < min;
  const btn = tone === "danger" ? "btn-danger" : tone === "success" ? "btn-success" : "btn-primary";
  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title={title} size="sm"
      footer={<>
        <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={btn} disabled={busy} onClick={() => { setTouched(true); if (!invalid) void onConfirm(text.trim()); }}>{busy ? "Working…" : confirmLabel}</button>
      </>}>
      <div className="text-sm text-ink-muted">{message}</div>
      {reason && (
        <div className="mt-4">
          <label className="label" htmlFor="confirm-reason">{reason.label}{reason.required && <span className="text-red-600"> *</span>}</label>
          <textarea id="confirm-reason" className={`input min-h-[90px] ${touched && invalid ? "input-error" : ""}`} value={text} onChange={(e) => setText(e.target.value)} placeholder={reason.placeholder} maxLength={1000} />
          {touched && invalid && <p className="field-error">Please enter at least {min} characters.</p>}
        </div>
      )}
    </Modal>
  );
}
