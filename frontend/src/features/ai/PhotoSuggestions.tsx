/**
 * AI pre-fill for the report forms: when a photo is added, a local model suggests a Category and a
 * Description. Suggestions only fill EMPTY fields, are clearly tagged, and can be undone or edited.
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
};
export type SuggestableField = "categoryId" | "description";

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
    if (get("categoryId") && (get("description") ?? "").trim()) return;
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
        // Re-check at response time: the user may have filled a field while the model was working.
        if (data.category && !get("categoryId")) applied.categoryId = data.category.id;
        if (data.description && !(get("description") ?? "").trim()) applied.description = data.description;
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

  /** Whether a field currently shows an untouched AI suggestion. */
  const isSuggested = (field: SuggestableField, current: string | undefined) => !!filled[field] && filled[field] === current;

  return { available, state, isSuggested, undo };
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

export function PhotoAnalysisStatus({ state }: { state: ReturnType<typeof usePhotoSuggestions>["state"] }) {
  if (state === "analysing") {
    return (
      <p className="mt-2 flex items-center gap-2 text-xs text-violet-700" role="status">
        <Spinner className="h-3.5 w-3.5 border-2" /> Analysing photo to suggest a category and description… you can keep filling in the form.
      </p>
    );
  }
  if (state === "done") return <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted" role="status"><Sparkles className="h-3 w-3 text-violet-600" aria-hidden /> Suggestions added from your photo – please check and edit them.</p>;
  if (state === "nothing") return <p className="mt-2 text-xs text-ink-muted" role="status">No confident suggestions from this photo – please fill in the details.</p>;
  return null; // idle / failed: stay quiet, the form works as normal
}
