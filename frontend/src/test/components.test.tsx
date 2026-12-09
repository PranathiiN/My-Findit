import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ClaimStatusBadge, MatchScore, ReportStatusBadge } from "../components/ui/Badges";
import { EVIDENCE_UPLOAD, FileUpload, IMAGE_UPLOAD, validateFile } from "../components/ui/FileUpload";
import { EmptyState, ErrorState } from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/Modal";
import { Pagination } from "../components/ui/Layout";
import { ToastProvider } from "../components/ui/Toast";
import { AuthProvider } from "../features/auth/AuthContext";
import { LoginPage, RegisterPage } from "../pages/auth/AuthPages";
import { reportSchema } from "../pages/employee/ReportFormPage";
import { notificationLink } from "../utils/format";

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><ToastProvider><AuthProvider>{ui}</AuthProvider></ToastProvider></MemoryRouter></QueryClientProvider>);
}

describe("status badges", () => {
  it("renders human-readable statuses", () => {
    render(<><ReportStatusBadge status="AWAITING_HANDOVER" /><ClaimStatusBadge status="UNDER_REVIEW" /></>);
    expect(screen.getByText("Awaiting handover")).toBeInTheDocument();
    expect(screen.getByText("Under review")).toBeInTheDocument();
  });
  it("labels match scores as similarity, not ownership probability", () => {
    render(<MatchScore score={87} />);
    expect(screen.getByText("87% match")).toHaveAttribute("title", expect.stringMatching(/not a probability of ownership/i));
  });
});

describe("feedback states", () => {
  it("shows an empty state with action and an error state with retry", async () => {
    const retry = vi.fn();
    render(<><EmptyState title="No items" message="Nothing here" action={<button>Add</button>} /><ErrorState message="Boom" onRetry={retry} /></>);
    expect(screen.getByText("No items")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
  });
  it("pagination disables prev on first page and moves to next", async () => {
    const onPage = vi.fn();
    render(<Pagination meta={{ page: 1, pageSize: 10, total: 25, totalPages: 3 }} onPage={onPage} />);
    expect(screen.getByRole("button", { name: /previous page/i })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /next page/i }));
    expect(onPage).toHaveBeenCalledWith(2);
    expect(screen.getByText(/Showing/).textContent).toContain("25");
  });
});

describe("confirmation dialog", () => {
  it("requires a reason before confirming a destructive action", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open onClose={() => undefined} onConfirm={onConfirm} title="Reject claim?" message="Sure?" confirmLabel="Reject" tone="danger" reason={{ label: "Reason", required: true, minLength: 5 }} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(/at least 5 characters/i)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/reason/i), "Does not match");
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onConfirm).toHaveBeenCalledWith("Does not match");
  });
});

describe("file upload validation", () => {
  const file = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type });
  it("accepts valid images and rejects wrong types, oversized and empty files", () => {
    expect(validateFile(file("a.png", "image/png", 1000), IMAGE_UPLOAD)).toBeNull();
    expect(validateFile(file("a.pdf", "application/pdf", 1000), IMAGE_UPLOAD)).toMatch(/unsupported/);
    expect(validateFile(file("a.pdf", "application/pdf", 1000), EVIDENCE_UPLOAD)).toBeNull();
    expect(validateFile(file("big.jpg", "image/jpeg", 6 * 1024 * 1024), IMAGE_UPLOAD)).toMatch(/larger than/);
    expect(validateFile(file("e.png", "image/png", 0), IMAGE_UPLOAD)).toMatch(/empty/);
  });
  it("previews selected files and lets the user remove them", async () => {
    globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
    globalThis.URL.revokeObjectURL = vi.fn();
    let files: File[] = [];
    const onChange = vi.fn((f: File[]) => { files = f; });
    const { rerender } = render(<FileUpload files={files} onChange={onChange} config={IMAGE_UPLOAD} />);
    await userEvent.upload(screen.getByTestId("upload-image"), [file("photo.png", "image/png", 2000)]);
    expect(onChange).toHaveBeenLastCalledWith([expect.any(File)]);
    rerender(<FileUpload files={files} onChange={onChange} config={IMAGE_UPLOAD} />);
    expect(screen.getByAltText("Preview of photo.png")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove photo.png" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
  it("shows a validation message for invalid files", async () => {
    render(<FileUpload files={[]} onChange={() => undefined} config={IMAGE_UPLOAD} />);
    await userEvent.upload(screen.getByTestId("upload-image"), [file("doc.txt", "text/plain", 10)], { applyAccept: false });
    expect(screen.getByRole("alert")).toHaveTextContent(/unsupported file type/);
  });
});

describe("report form validation", () => {
  it("requires mandatory fields and rejects future dates", () => {
    const r = reportSchema.safeParse({ name: "", categoryId: "", description: "short", locationId: "", eventDate: "2999-01-01" });
    expect(r.success).toBe(false);
    const fields = Object.keys(r.error!.flatten().fieldErrors);
    expect(fields).toEqual(expect.arrayContaining(["name", "categoryId", "description", "locationId", "eventDate"]));
  });
});

describe("auth pages", () => {
  it("login shows validation errors without calling the API", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "AUTHENTICATION_REQUIRED" } }), { status: 401 }));
    wrap(<LoginPage />);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1)); // session restore (/auth/me)
    await userEvent.click(screen.getByRole("button", { name: "Sign In" }));
    expect(await screen.findByText("Email is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
  it("registration enforces the password policy and matching confirmation", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 401 }));
    wrap(<RegisterPage />);
    await userEvent.type(screen.getByLabelText("Full name"), "Test User");
    await userEvent.type(screen.getByLabelText("Work email"), "t@x.com");
    await userEvent.type(screen.getByLabelText("Password"), "weak");
    await userEvent.type(screen.getByLabelText("Confirm password"), "other");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("At least 12 characters")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    expect(screen.getByText(/creates an/i)).toHaveTextContent("Employee");
    vi.restoreAllMocks();
  });
});

describe("notification navigation", () => {
  it("maps entities to the right screen per role", () => {
    expect(notificationLink({ entityType: "CLAIM", entityId: "1" }, false)).toBe("/claims/1");
    expect(notificationLink({ entityType: "CLAIM", entityId: "1" }, true)).toBe("/admin/claims/1");
    expect(notificationLink({ entityType: "MATCH", entityId: "2" }, false)).toBe("/matches/2");
    expect(notificationLink({ entityType: "REPORT", entityId: "3" }, false)).toBe("/items/3");
    expect(notificationLink({ entityType: null, entityId: null }, false)).toBeNull();
  });
});
