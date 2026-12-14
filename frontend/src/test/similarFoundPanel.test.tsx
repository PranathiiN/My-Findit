import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SimilarFoundPanel, type LostDraft, type SimilarFoundItem } from "../features/lost-check/SimilarFoundPanel";

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });
const item = (over: Partial<SimilarFoundItem> = {}): SimilarFoundItem => ({
  id: "f1", ref: "F-00013", name: "Blue Water Bottle", description: "Blue steel bottle", category: "Bottles", location: "Cafeteria", eventDate: "2026-12-12",
  imageId: null, similarity: 92, strength: "strong", reasons: ["Same type of item (bottle)", "Same color (blue)"], alreadyClaimed: false, ...over,
});

function renderPanel(draft: LostDraft) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<MemoryRouter><QueryClientProvider client={qc}><SimilarFoundPanel draft={draft} /></QueryClientProvider></MemoryRouter>);
}

afterEach(() => vi.restoreAllMocks());

describe("'Is it one of these?' panel on Report Lost", () => {
  it("stays hidden and silent until at least 3 characters of the item name are typed", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderPanel({ name: "bo" });
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByTestId("similar-found")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lists similar found items with View and This is mine actions", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [item(), item({ id: "f2", ref: "F-00020", name: "Steel flask", strength: "possible", similarity: 60, reasons: [] })], total: 2 }));
    renderPanel({ name: "blue bottle", color: "Blue", categoryId: "" });
    expect(await screen.findByText("Blue Water Bottle")).toBeInTheDocument();
    expect(screen.getByText("Strong match")).toBeInTheDocument();
    expect(screen.getByText("Possible match")).toBeInTheDocument();
    expect(screen.getByText(/Same color \(blue\)/)).toBeInTheDocument();
    const [view] = screen.getAllByRole("link", { name: /View item/ });
    expect(view).toHaveAttribute("href", "/items/f1");
    expect(view).toHaveAttribute("target", "_blank"); // keeps the half-filled form
    expect(screen.getAllByRole("link", { name: /This is mine/ })[0]).toHaveAttribute("href", "/items/f1/claim");
    const url = String(fetch.mock.calls[0][0]);
    expect(url).toContain("/reports/similar-found?");
    expect(url).toContain("name=blue+bottle");
    expect(url).toContain("color=Blue");
    expect(url).not.toContain("categoryId"); // empty fields aren't sent
  });

  it("says so when nothing similar has been found yet", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [], total: 0 }));
    renderPanel({ name: "umbrella" });
    expect(await screen.findByTestId("similar-found-empty")).toHaveTextContent(/No similar found items yet/);
  });

  it("replaces 'This is mine' for items the person has already claimed, and links to more results", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [item({ alreadyClaimed: true })], total: 4 }));
    renderPanel({ name: "bottle" });
    expect(await screen.findByText("You've already claimed this")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /This is mine/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /3 more similar items/ })).toHaveAttribute("href", "/browse?type=FOUND&q=bottle");
  });

  it("waits for typing to pause before searching", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [], total: 0 }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (name: string) => <MemoryRouter><QueryClientProvider client={qc}><SimilarFoundPanel draft={{ name }} /></QueryClientProvider></MemoryRouter>;
    // The form starts with an empty name, then the person types quickly.
    const { rerender } = render(ui(""));
    rerender(ui("bot"));
    rerender(ui("bott"));
    rerender(ui("bottl"));
    rerender(ui("bottle"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(String(fetch.mock.calls[0][0])).toContain("name=bottle");
  });

  it("disappears quietly if the lookup fails, leaving the form usable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "X", message: "x" } }), { status: 500 }));
    renderPanel({ name: "bottle" });
    await new Promise((r) => setTimeout(r, 700));
    expect(screen.queryByTestId("similar-found")).not.toBeInTheDocument();
  });
});
