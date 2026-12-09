import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

type FieldProps = { label: string; error?: string; hint?: ReactNode; required?: boolean; htmlFor: string; children: ReactNode; className?: string; aside?: ReactNode };
export function Field({ label, error, hint, required, htmlFor, children, className = "", aside }: FieldProps) {
  const labelEl = <label className="label" htmlFor={htmlFor}>{label}{required && <span className="text-red-600" aria-hidden> *</span>}</label>;
  return (
    <div className={className}>
      {aside ? <div className="flex items-start justify-between gap-2">{labelEl}{aside}</div> : labelEl}
      {children}
      {error ? <p className="field-error" id={`${htmlFor}-error`} role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

type Invalid = { invalid?: boolean };
export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Invalid>(({ invalid, className = "", ...props }, ref) => (
  <input ref={ref} aria-invalid={invalid || undefined} aria-describedby={invalid && props.id ? `${props.id}-error` : undefined} className={`input ${invalid ? "input-error" : ""} ${className}`} {...props} />
));
TextInput.displayName = "TextInput";

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Invalid>(({ invalid, className = "", ...props }, ref) => (
  <textarea ref={ref} aria-invalid={invalid || undefined} aria-describedby={invalid && props.id ? `${props.id}-error` : undefined} className={`input min-h-[96px] ${invalid ? "input-error" : ""} ${className}`} {...props} />
));
TextArea.displayName = "TextArea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & Invalid>(({ invalid, className = "", children, ...props }, ref) => (
  <select ref={ref} aria-invalid={invalid || undefined} aria-describedby={invalid && props.id ? `${props.id}-error` : undefined} className={`input pr-8 ${invalid ? "input-error" : ""} ${className}`} {...props}>{children}</select>
));
Select.displayName = "Select";

export function Toggle({ checked, onChange, label, description, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
        {description && <p className="text-xs text-ink-muted">{description}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-primary" : "bg-slate-300"}`}>
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
    </div>
  );
}
