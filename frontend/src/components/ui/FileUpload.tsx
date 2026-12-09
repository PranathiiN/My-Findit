import { Camera, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatBytes } from "../../utils/format";

export type UploadConfig = { maxFiles: number; maxBytes: number; accept: string[]; label: string; hint?: string; kind: "image" | "evidence" };

export const IMAGE_UPLOAD: UploadConfig = { maxFiles: 3, maxBytes: 5 * 1024 * 1024, accept: ["image/jpeg", "image/png", "image/webp"], label: "Upload a photo", hint: "Drag and drop or click to browse (JPG, PNG, WEBP – max 5 MB each, up to 3)", kind: "image" };
export const EVIDENCE_UPLOAD: UploadConfig = { maxFiles: 5, maxBytes: 10 * 1024 * 1024, accept: ["image/jpeg", "image/png", "image/webp", "application/pdf"], label: "Upload supporting evidence", hint: "Receipts, photos, serial numbers (JPG, PNG, WEBP or PDF – max 10 MB each, up to 5). Visible only to you and administrators.", kind: "evidence" };

const EXT: Record<string, RegExp> = { "image/jpeg": /\.jpe?g$/i, "image/png": /\.png$/i, "image/webp": /\.webp$/i, "application/pdf": /\.pdf$/i };

/** Client-side validation (the server re-validates file content). Exported for tests. */
export function validateFile(file: File, cfg: UploadConfig): string | null {
  const typeOk = cfg.accept.includes(file.type) || cfg.accept.some((t) => EXT[t]?.test(file.name));
  if (!typeOk) return `${file.name}: unsupported file type`;
  if (file.size > cfg.maxBytes) return `${file.name}: larger than ${formatBytes(cfg.maxBytes)}`;
  if (file.size === 0) return `${file.name}: file is empty`;
  return null;
}

type Existing = { id: string; url: string; name: string };

/**
 * File picker with preview, remove and replace (screen 46 – upload preview & validation states).
 */
export function FileUpload({ files, onChange, config, existing = [], onRemoveExisting, error }: {
  files: File[]; onChange: (files: File[]) => void; config: UploadConfig; existing?: Existing[]; onRemoveExisting?: (id: string) => void; error?: string;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const replaceIndex = useRef<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const previews = useMemo(() => files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((p) => p && URL.revokeObjectURL(p)), [previews]);
  const remaining = config.maxFiles - existing.length - files.length;

  function add(list: FileList | null) {
    if (!list) return;
    const errs: string[] = [];
    const accepted: File[] = [];
    for (const f of Array.from(list)) {
      const e = validateFile(f, config);
      if (e) errs.push(e);
      else accepted.push(f);
    }
    if (replaceIndex.current !== null && accepted[0]) {
      const next = [...files];
      next[replaceIndex.current] = accepted[0];
      onChange(next);
    } else {
      const room = Math.max(0, remaining);
      if (accepted.length > room) errs.push(`You can attach up to ${config.maxFiles} files`);
      onChange([...files, ...accepted.slice(0, room)]);
    }
    replaceIndex.current = null;
    setErrors(errs);
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <input ref={input} id={inputId} type="file" className="sr-only" accept={config.accept.join(",")} multiple={config.maxFiles > 1} onChange={(e) => add(e.target.files)} aria-label={config.label} data-testid={`upload-${config.kind}`} />
      {remaining > 0 && (
        <label htmlFor={inputId}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${dragging ? "border-primary bg-primary-50" : error ? "border-red-300 bg-red-50/40" : "border-primary-200 bg-primary-50/40 hover:border-primary hover:bg-primary-50"}`}>
          <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-primary shadow-sm">{config.kind === "image" ? <Camera className="h-5 w-5" /> : <Upload className="h-5 w-5" />}</span>
          <span className="text-sm font-semibold text-primary">{config.label}</span>
          {config.hint && <span className="mt-1 max-w-sm text-xs text-ink-muted">{config.hint}</span>}
        </label>
      )}
      {(errors.length > 0 || error) && (
        <ul className="mt-2 space-y-0.5" role="alert">{[...errors, ...(error ? [error] : [])].map((e) => <li key={e} className="field-error">{e}</li>)}</ul>
      )}
      {(existing.length > 0 || files.length > 0) && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {existing.map((x) => (
            <li key={x.id} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white">
              <img src={x.url} alt={x.name} className="h-28 w-full object-cover" />
              <div className="flex items-center justify-between gap-1 px-2 py-1.5"><span className="truncate text-xs text-ink-muted">{x.name}</span>
                {onRemoveExisting && <button type="button" className="btn-icon h-7 w-7 text-red-600" onClick={() => onRemoveExisting(x.id)} aria-label={`Remove ${x.name}`}><Trash2 className="h-4 w-4" /></button>}
              </div>
            </li>
          ))}
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="relative overflow-hidden rounded-xl border border-primary-200 bg-white">
              {previews[i] ? <img src={previews[i]!} alt={`Preview of ${f.name}`} className="h-28 w-full object-cover" /> : <div className="flex h-28 items-center justify-center bg-slate-50"><FileText className="h-10 w-10 text-ink-soft" /></div>}
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="min-w-0 truncate text-xs text-ink-muted" title={f.name}>{f.name} · {formatBytes(f.size)}</span>
                <span className="flex shrink-0">
                  <button type="button" className="btn-icon h-7 w-7" onClick={() => { replaceIndex.current = i; input.current?.click(); }} aria-label={`Replace ${f.name}`}><RefreshCw className="h-3.5 w-3.5" /></button>
                  <button type="button" className="btn-icon h-7 w-7 text-red-600" onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                </span>
              </div>
              <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">New</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
