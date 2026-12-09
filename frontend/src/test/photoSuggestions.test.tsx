import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiSuggestedTag, PhotoAnalysisStatus, usePhotoSuggestions, type SuggestableField } from "../features/ai/PhotoSuggestions";

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });

/** Minimal stand-in for the report form: two fields wired to the hook exactly like ReportFormPage. */
function Harness({ initial = {}, photo }: { initial?: Partial<Record<SuggestableField, string>>; photo?: File }) {
  const values = useRef<Record<SuggestableField, string>>({ categoryId: "", description: "", ...initial });
  const [, rerender] = useState(0);
  const get = useCallback((f: SuggestableField) => values.current[f], []);
  const set = useCallback((f: SuggestableField, v: string) => { values.current[f] = v; rerender((n) => n + 1); }, []);
  const ai = usePhotoSuggestions({ enabled: true, photo, get, set });
  return (
    <div>
      <PhotoAnalysisStatus state={ai.state} />
      <div data-testid="category">{values.current.categoryId}</div>
      {ai.isSuggested("categoryId", values.current.categoryId) && <div data-testid="category-tag"><AiSuggestedTag onUndo={() => ai.undo("categoryId")} /></div>}
      <div data-testid="description">{values.current.description}</div>
      {ai.isSuggested("description", values.current.description) && <div data-testid="description-tag"><AiSuggestedTag onUndo={() => ai.undo("description")} /></div>}
      <button type="button" onClick={() => set("description", "Edited by me: blue bottle, cat sticker")}>edit description</button>
    </div>
  );
}

function renderHarness(props: Parameters<typeof Harness>[0]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p: Parameters<typeof Harness>[0]) => <QueryClientProvider client={qc}><Harness {...p} /></QueryClientProvider>;
  const result = render(ui(props));
  return { ...result, setPhoto: (photo?: File) => result.rerender(ui({ ...props, photo })) };
}

function mockAi(suggestion: unknown, available = true) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/ai/status")) return json({ photoSuggestions: available });
    if (url.endsWith("/ai/photo-suggestions")) return json(typeof suggestion === "function" ? suggestion() : suggestion);
    return new Response("{}", { status: 404 });
  });
}

const BOTTLE = { available: true, category: { id: "cat-bottles", name: "Bottles", confidence: 0.99 }, description: "A blue steel water bottle with a wooden lid." };
const BAG = { available: true, category: { id: "cat-bags", name: "Bags", confidence: 0.95 }, description: "A black laptop bag with a shoulder strap." };

const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], "bottle.jpg", { type: "image/jpeg" });

afterEach(() => vi.restoreAllMocks());

describe("AI photo suggestions on the report form", () => {
  it("fills empty Category and Description, tags them, and Undo clears a suggestion", async () => {
    mockAi({ available: true, category: { id: "cat-bottles", name: "Bottles & Containers", confidence: 0.99 }, description: "A blue steel water bottle with a wooden lid." });
    renderHarness({ photo: photo() });
    expect(await screen.findByText(/Suggestions added from your photo/)).toBeInTheDocument();
    expect(screen.getByTestId("category")).toHaveTextContent("cat-bottles");
    expect(screen.getByTestId("description")).toHaveTextContent("A blue steel water bottle with a wooden lid.");
    expect(screen.getByTestId("category-tag")).toHaveTextContent("AI suggested");

    await userEvent.click(screen.getByTestId("description-tag").querySelector("button")!);
    expect(screen.getByTestId("description")).toBeEmptyDOMElement();
    expect(screen.queryByTestId("description-tag")).not.toBeInTheDocument();
    expect(screen.getByTestId("category-tag")).toBeInTheDocument();
  });

  it("never overwrites what the user already entered", async () => {
    mockAi({ available: true, category: { id: "cat-bottles", name: "Bottles", confidence: 0.9 }, description: "A blue steel water bottle with a wooden lid." });
    renderHarness({ photo: photo(), initial: { description: "My own words about the bottle" } });
    await waitFor(() => expect(screen.getByTestId("category")).toHaveTextContent("cat-bottles"));
    expect(screen.getByTestId("description")).toHaveTextContent("My own words about the bottle");
    expect(screen.queryByTestId("description-tag")).not.toBeInTheDocument();
  });

  it("removes untouched suggestions when the photo is deleted, but keeps the user's edits", async () => {
    mockAi(BOTTLE);
    const view = renderHarness({ photo: photo() });
    await waitFor(() => expect(screen.getByTestId("category")).toHaveTextContent("cat-bottles"));
    await userEvent.click(screen.getByText("edit description"));

    view.setPhoto(undefined);
    expect(screen.getByTestId("category")).toBeEmptyDOMElement(); // untouched AI value withdrawn
    expect(screen.getByTestId("description")).toHaveTextContent("Edited by me"); // user's edit kept
    expect(screen.queryByTestId("category-tag")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("replacing the photo replaces the suggestions", async () => {
    let next = BOTTLE;
    mockAi(() => next);
    const view = renderHarness({ photo: photo() });
    await waitFor(() => expect(screen.getByTestId("category")).toHaveTextContent("cat-bottles"));

    next = BAG;
    view.setPhoto(new File([new Uint8Array([0xff, 0xd8, 0xff])], "bag.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(screen.getByTestId("category")).toHaveTextContent("cat-bags"));
    expect(screen.getByTestId("description")).toHaveTextContent("A black laptop bag");
    expect(screen.getByTestId("description-tag")).toBeInTheDocument();
  });

  it("deleting the photo while it is being analysed means nothing gets filled", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/ai/status")) return json({ photoSuggestions: true });
      await gate;
      return json(BOTTLE);
    });
    const view = renderHarness({ photo: photo() });
    expect(await screen.findByText(/Analysing photo/)).toBeInTheDocument();
    view.setPhoto(undefined);
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("category")).toBeEmptyDOMElement();
    expect(screen.getByTestId("description")).toBeEmptyDOMElement();
    expect(screen.queryByText(/Analysing photo/)).not.toBeInTheDocument();
  });

  it("does nothing (and sends no photo) when AI is unavailable", async () => {
    const spy = mockAi({}, false);
    renderHarness({ photo: photo() });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1)); // status check only
    expect(spy.mock.calls.some(([u]) => String(u).includes("photo-suggestions"))).toBe(false);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
