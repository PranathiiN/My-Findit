import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiSuggestedTag, PhotoAnalysisStatus, usePhotoSuggestions, type SuggestableField } from "../features/ai/PhotoSuggestions";

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });

/** Minimal stand-in for the report form: the suggestable fields wired to the hook exactly like ReportFormPage. */
const EMPTY: Record<SuggestableField, string> = { name: "", categoryId: "", description: "", color: "", brand: "", identifyingMarks: "" };
function Harness({ initial = {}, photo }: { initial?: Partial<Record<SuggestableField, string>>; photo?: File }) {
  const values = useRef<Record<SuggestableField, string>>({ ...EMPTY, ...initial });
  const [, rerender] = useState(0);
  const get = useCallback((f: SuggestableField) => values.current[f], []);
  const set = useCallback((f: SuggestableField, v: string) => { values.current[f] = v; rerender((n) => n + 1); }, []);
  const ai = usePhotoSuggestions({ enabled: true, photo, get, set });
  return (
    <div>
      <PhotoAnalysisStatus state={ai.state} filled={ai.filledLabels} onUndoAll={ai.undoAll} />
      {(["name", "color", "brand", "identifyingMarks"] as const).map((f) => (
        <div key={f}>
          <div data-testid={f}>{values.current[f]}</div>
          {ai.isSuggested(f, values.current[f]) && <div data-testid={`${f}-tag`}><AiSuggestedTag onUndo={() => ai.undo(f)} /></div>}
        </div>
      ))}
      <button type="button" onClick={() => set("color", "Navy blue")}>edit color</button>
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

  it("fills item name, color, brand and visible text too, and lists what it filled", async () => {
    mockAi({ ...BOTTLE, name: { value: "Water bottle", confidence: 0.81 }, color: { value: "Blue", confidence: 0.6 }, brand: { value: "Milton", source: "text" }, identifyingMarks: 'Visible text: "AK-2024"' });
    renderHarness({ photo: photo() });
    expect(await screen.findByText(/Suggestions added from your photo: Item name, Category, Description, Color, Brand, Identifying marks/)).toBeInTheDocument();
    expect(screen.getByTestId("name")).toHaveTextContent("Water bottle");
    expect(screen.getByTestId("color")).toHaveTextContent("Blue");
    expect(screen.getByTestId("brand")).toHaveTextContent("Milton");
    expect(screen.getByTestId("identifyingMarks")).toHaveTextContent('Visible text: "AK-2024"');
    for (const f of ["name", "color", "brand", "identifyingMarks"]) expect(screen.getByTestId(`${f}-tag`)).toHaveTextContent("AI suggested");
  });

  it("Undo all clears the untouched suggestions but keeps the user's edits", async () => {
    mockAi({ ...BOTTLE, name: { value: "Water bottle", confidence: 0.81 }, color: { value: "Blue", confidence: 0.6 } });
    renderHarness({ photo: photo() });
    await waitFor(() => expect(screen.getByTestId("name")).toHaveTextContent("Water bottle"));
    await userEvent.click(screen.getByText("edit color"));
    await userEvent.click(screen.getByRole("button", { name: /Undo all/ }));
    expect(screen.getByTestId("name")).toBeEmptyDOMElement();
    expect(screen.getByTestId("category")).toBeEmptyDOMElement();
    expect(screen.getByTestId("description")).toBeEmptyDOMElement();
    expect(screen.getByTestId("color")).toHaveTextContent("Navy blue"); // the user's edit stays
    expect(screen.queryByText(/Suggestions added/)).not.toBeInTheDocument();
  });

  it("doesn't touch fields the user already filled, and still asks for the empty ones", async () => {
    const spy = mockAi({ ...BOTTLE, name: { value: "Water bottle", confidence: 0.81 }, brand: { value: "Milton", source: "text" } });
    renderHarness({ photo: photo(), initial: { name: "My flask", brand: "Cello" } });
    await waitFor(() => expect(screen.getByTestId("category")).toHaveTextContent("cat-bottles"));
    expect(screen.getByTestId("name")).toHaveTextContent("My flask");
    expect(screen.getByTestId("brand")).toHaveTextContent("Cello");
    expect(screen.queryByTestId("name-tag")).not.toBeInTheDocument();
    expect(spy.mock.calls.some(([u]) => String(u).includes("photo-suggestions"))).toBe(true);
  });

  it("works with an older service that only suggests category and description", async () => {
    mockAi(BOTTLE);
    renderHarness({ photo: photo() });
    expect(await screen.findByText(/Suggestions added from your photo: Category, Description –/)).toBeInTheDocument();
    expect(screen.getByTestId("name")).toBeEmptyDOMElement();
  });
});
