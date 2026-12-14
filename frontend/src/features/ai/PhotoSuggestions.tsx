/**
 * AI pre-fill for the report forms: when a photo is added, a local model suggests the Item name, Category,
 * Description, Color, Brand and any visible text (as Identifying marks). Suggestions only fill EMPTY fields, are
 * clearly tagged, and can be undone one by one or all at once, or simply edited.
 * If AI is disabled or unavailable nothing is shown and the form works exactly as before.
 */
import { useQuery } from "@tanstack/react-query";
import { Sparkles, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "../../components/ui/Feedback";
import { api } from "../../services/api";

export type PhotoSuggestionResult = {
  available: boolean;
  category: { id: string; name: string; confidence: number } | null;
  description: string | null;
  // Optional so an older backend/AI service (category + description only) keeps working.
  name?: { value: string; confidence: number } | null;
  color?: { value: string; confidence: number } | null;
  brand?: { value: string; source: "text" | "caption" } | null;
  identifyingMarks?: string | null;
};
export type SuggestableField = "name" | "categoryId" | "description" | "color" | "brand" | "identifyingMarks";

/** Form order, and the labels used in the "filled from your photo" message. */
export const SUGGESTABLE: { field: SuggestableField; label: string }[] = [
  { field: "name", label: "Item name" },
  { field: "categoryId", label: "Category" },
  { field: "description", label: "Description" },
  { field: "color", label: "Color" },
  { field: "brand", label: "Brand" },
  { field: "identifyingMarks", label: "Identifying marks" },
];

function valuesFrom(data: PhotoSuggestionResult): Partial<Record<SuggestableField, string>> {
  return {
    name: data.name?.value, categoryId: data.category?.id, description: data.description ?? undefined,
    color: data.color?.value, brand: data.brand?.value, identifyingMarks: data.identifyingMarks ?? undefined,
  };
}

type Accessors = {
  /** Current value of a form field. */
  get: (field: SuggestableField) => string | undefined;
  /** Set a form field (marks the form dirty). */
  set: (field: SuggestableField, value: string) => void;
};

export function useAiAssistAvailable(enabled: boolean) {
  const q = useQuery({
    queryKey: ["ai-status"],
    queryFn: () => api<{ data: { photoSuggestions: boolean } }>("/ai/status").then((r) => r.data.photoSuggestions),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  return enabled && q.data === true;
}

export function usePhotoSuggestions({ enabled, photo, get, set }: Accessors & { enabled: boolean; photo: File | undefined }) {
  const available = useAiAssistAvailable(enabled);
  const [state, setState] = useState<"idle" | "analysing" | "done" | "nothing" | "failed">("idle");
  /** Values the AI put in, per field – the tag shows only while the field still holds that value. */
  const [filled, setFilled] = useState<Partial<Record<SuggestableField, string>>>({});
  const filledRef = useRef(filled);
  filledRef.current = filled;
  /** The photo the current suggestions came from. */
  const analysed = useRef<File | null>(null);

  useEffect(() => {
    // The source photo was removed or replaced: withdraw suggestions the user hasn't changed
    // (anything they edited is theirs and stays). A replacement photo is then analysed afresh.
    if (analysed.current && analysed.current !== photo) {
      for (const [field, value] of Object.entries(filledRef.current) as [SuggestableField, string | undefined][]) {
        if (value && get(field) === value) set(field, "");
      }
      setFilled({});
      setState("idle");
      analysed.current = null;
    }
    if (!available || !photo || analysed.current === photo) return;
    // Nothing to fill? Don't send the photo at all.
    if (SUGGESTABLE.every(({ field }) => (get(field) ?? "").trim())) return;
    analysed.current = photo;
    let cancelled = false;
    setState("analysing");
    const form = new FormData();
    form.append("image", photo);
    api<{ data: PhotoSuggestionResult }>("/ai/photo-suggestions", { method: "POST", form })
      .then(({ data }) => {
        if (cancelled) return;
        if (!data.available) return setState("failed");
        const applied: Partial<Record<SuggestableField, string>> = {};
        const values = valuesFrom(data);
        // Re-check at response time: the user may have filled a field while the model was working.
        for (const { field } of SUGGESTABLE) {
          const v = values[field];
          if (v && !(get(field) ?? "").trim()) applied[field] = v;
        }
        for (const [field, value] of Object.entries(applied) as [SuggestableField, string][]) set(field, value);
        setFilled((f) => ({ ...f, ...applied }));
        setState(Object.keys(applied).length ? "done" : "nothing");
      })
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
    };
  }, [available, photo, get, set]);

  const undo = useCallback((field: SuggestableField) => {
    set(field, "");
    setFilled((f) => ({ ...f, [field]: undefined }));
  }, [set]);

  /** Clear every suggestion the user hasn't changed (their edits stay). */
  const undoAll = useCallback(() => {
    for (const [field, value] of Object.entries(filledRef.current) as [SuggestableField, string | undefined][]) {
      if (value && get(field) === value) set(field, "");
    }
    setFilled({});
    setState("idle");
  }, [get, set]);

  /** Whether a field currently shows an untouched AI suggestion. */
  const isSuggested = (field: SuggestableField, current: string | undefined) => !!filled[field] && filled[field] === current;

  /** Labels of the fields the photo filled in, in form order. */
  const filledLabels = SUGGESTABLE.filter(({ field }) => filled[field]).map((s) => s.label);

  return { available, state, isSuggested, undo, undoAll, filledLabels };
}

export function AiSuggestedTag({ onUndo }: { onUndo: () => void }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs">
      <span className="badge bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-100"><Sparkles className="h-3 w-3" aria-hidden /> AI suggested</span>
      <button type="button" onClick={onUndo} className="inline-flex items-center gap-0.5 font-medium text-ink-muted hover:text-ink focus:outline-none focus-visible:underline">
        <Undo2 className="h-3 w-3" aria-hidden /> Undo
      </button>
    </span>
  );
}

export function PhotoAnalysisStatus({ state, filled = [], onUndoAll }: { state: ReturnType<typeof usePhotoSuggestions>["state"]; filled?: string[]; onUndoAll?: () => void }) {
  if (state === "analysing") {
    return (
      <p className="mt-2 flex items-center gap-2 text-xs text-violet-700" role="status">
        <Spinner className="h-3.5 w-3.5 border-2" /> Analysing photo to fill in the details… you can keep filling in the form.
      </p>
    );
  }
  if (state === "done") {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-muted" role="status">
        <Sparkles className="h-3 w-3 text-violet-600" aria-hidden />
        <span>Suggestions added from your photo{filled.length ? `: ${filled.join(", ")}` : ""} – please check and edit them.</span>
        {onUndoAll && (
          <button type="button" onClick={onUndoAll} className="inline-flex items-center gap-0.5 font-medium text-ink-muted hover:text-ink focus:outline-none focus-visible:underline">
            <Undo2 className="h-3 w-3" aria-hidden /> Undo all
          </button>
        )}
      </p>
    );
  }
  if (state === "nothing") return <p className="mt-2 text-xs text-ink-muted" role="status">No confident suggestions from this photo – please fill in the details.</p>;
  return null; // idle / failed: stay quiet, the form works as normal
}
