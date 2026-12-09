import { expect, request as pwRequest, test, type APIRequestContext, type Page } from "@playwright/test";
import sharp from "sharp";
import { E2E } from "./e2e.config";

/**
 * PRD workflows A, B and C exercised through the real UI, API and PostgreSQL database.
 * Setup steps that are not under test (extra users, some reports) use the API for speed.
 */

const PASSWORD = "E2eEmployee#2026";
const uid = () => Math.random().toString(36).slice(2, 7);
const today = () => new Date().toISOString().slice(0, 10);

async function apiUser(name: string) {
  const ctx = await pwRequest.newContext({ baseURL: E2E.web });
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}.${uid()}@e2e.local`;
  const res = await ctx.post("/api/auth/register", { data: { email, displayName: name, password: PASSWORD } });
  expect(res.status()).toBe(201);
  return { ctx, email, name };
}

async function catalogIds(ctx: APIRequestContext) {
  const cats = (await (await ctx.get("/api/categories")).json()).data as { id: string; name: string }[];
  const locs = (await (await ctx.get("/api/locations")).json()).data as { id: string; name: string }[];
  return { electronics: cats.find((c) => c.name === "Electronics")!.id, bottles: cats.find((c) => c.name === "Bottles & Containers")!.id, room2: locs.find((l) => l.name === "Meeting Room 2")!.id, cafeteria: locs.find((l) => l.name === "Cafeteria")!.id };
}

async function apiReport(ctx: APIRequestContext, type: "lost" | "found", data: Record<string, unknown>) {
  const res = await ctx.post(`/api/reports/${type}`, { multipart: { data: JSON.stringify({ eventDate: today(), ...data }) } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data as { id: string; name: string };
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).first().click({ force: true }).catch(async () => {
    await page.context().clearCookies();
  });
  await page.context().clearCookies();
}

async function waitForMatch(ctx: APIRequestContext, reportId: string) {
  await expect.poll(async () => (await (await ctx.get(`/api/matches?reportId=${reportId}`)).json()).meta.total, { timeout: 20_000 }).toBeGreaterThan(0);
}

test.describe.configure({ mode: "serial" });

test("Workflow A: lost report → found report → match → claim → approval → handover → returned", async ({ page }) => {
  const owner = `Olivia Owner ${uid()}`;
  const ownerEmail = `olivia.${uid()}@e2e.local`;

  // 1. Owner registers and reports a lost item through the UI.
  await page.goto("/register");
  await page.getByLabel("Full name").fill(owner);
  await page.getByLabel("Work email").fill(ownerEmail);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();

  await page.goto("/report/lost");
  await page.getByLabel("Item name").fill("Sony Wireless Headphones");
  await page.getByLabel("Category").selectOption({ label: "Electronics" });
  await page.getByLabel("Description").fill("Black over-ear headphones in a grey zip case, left after a meeting.");
  await page.getByLabel("Brand").fill("Sony");
  await page.getByLabel("Color").fill("Black");
  await page.getByLabel("Last seen location").selectOption({ label: "Meeting Room 2 · Main Building" });
  await page.getByLabel("Identifying marks").fill("Initials OO written inside the case");
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(page.getByText("Report submitted")).toBeVisible();
  const lostUrl = page.url();
  await logout(page);

  // 2. Another employee reports the found item (with a photo) through the UI.
  const finder = await apiUser("Felix Finder");
  await login(page, finder.email);
  await page.goto("/report/found");
  await page.getByLabel("Item name").fill("Black Sony headphones");
  await page.getByLabel("Category").selectOption({ label: "Electronics" });
  await page.getByLabel("Description").fill("Over-ear headphones found on the table in a grey case.");
  await page.getByLabel("Brand").fill("Sony");
  await page.getByLabel("Color").fill("Black");
  await page.getByLabel("Found location").selectOption({ label: "Meeting Room 2 · Main Building" });
  const png = await sharp({ create: { width: 120, height: 90, channels: 3, background: "#222831" } }).png().toBuffer();
  await page.getByTestId("upload-image").setInputFiles({ name: "headphones.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Preview of headphones.png")).toBeVisible();
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(page.getByText("Report submitted")).toBeVisible();
  await expect(page.getByRole("img", { name: "Black Sony headphones" })).toBeVisible();
  await logout(page);

  // 3. Owner is notified of the match, reviews it and submits a claim.
  await login(page, ownerEmail);
  await expect.poll(async () => {
    await page.goto("/notifications");
    return page.getByText("A potential match was found for your lost item").count();
  }, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.getByText("A potential match was found for your lost item").first().click();
  await expect(page.getByRole("heading", { name: "Match details" })).toBeVisible();
  await expect(page.getByText("Same brand (Sony)")).toBeVisible();
  await page.getByRole("link", { name: "Claim This Item" }).click();
  await page.getByLabel(/Why do you believe this item is yours/).fill("These are mine – the case has my initials OO written inside and a small tear on the zip.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit claim" }).click();
  await expect(page.getByRole("heading", { name: /Claim C-\d+/ })).toBeVisible();
  await expect(page.getByText("Pending").first()).toBeVisible();
  const claimUrl = page.url();
  await logout(page);

  // 4. Admin approves the claim and records the handover.
  await login(page, E2E.adminEmail, E2E.adminPassword);
  await page.goto("/admin/claims?status=PENDING");
  await page.getByRole("row", { name: /Black Sony headphones/ }).getByRole("link", { name: "Review" }).click();
  await expect(page.getByText("Initials OO written inside the case")).toBeVisible(); // reviewer sees confidential marks
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve claim" }).click();
  await expect(page.getByText(/Claim approved. Record the handover/)).toBeVisible();
  await page.getByRole("button", { name: "Record handover" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Complete handover" }).click();
  await expect(page.getByText(/Handover recorded/)).toBeVisible();
  await logout(page);

  // 5. Owner sees the completed claim, and the item is marked returned.
  await login(page, ownerEmail);
  await page.goto(claimUrl);
  await expect(page.getByText("Item returned")).toBeVisible();
  await expect(page.getByText("Completed").first()).toBeVisible();
  await page.goto(lostUrl);
  await expect(page.getByText("Resolved").first()).toBeVisible();
});

test("Workflow B: found report matches existing lost report → owner notified → claim → admin rejects → claimant notified", async ({ page }) => {
  const owner = await apiUser("Bella Owner");
  const ids = await catalogIds(owner.ctx);
  const lost = await apiReport(owner.ctx, "lost", { name: "Blue Water Bottle", categoryId: ids.bottles, locationId: ids.cafeteria, description: "Navy steel bottle with bamboo lid", color: "Navy blue", identifyingMarks: "cat sticker" });

  // Finder reports the found item via the UI.
  const finder = await apiUser("Bruno Finder");
  await login(page, finder.email);
  await page.goto("/report/found");
  await page.getByLabel("Item name").fill("Blue bottle");
  await page.getByLabel("Category").selectOption({ label: "Bottles & Containers" });
  await page.getByLabel("Description").fill("Blue steel water bottle with a wooden lid near the coffee machine.");
  await page.getByLabel("Color").fill("Blue");
  await page.getByLabel("Found location").selectOption({ label: "Cafeteria · Main Building" });
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(page.getByText("Report submitted")).toBeVisible();
  await logout(page);

  await waitForMatch(owner.ctx, lost.id);
  const notes = (await (await owner.ctx.get("/api/notifications")).json()).data as { type: string }[];
  expect(notes.some((n) => n.type === "MATCH_FOUND")).toBe(true);

  // Owner claims through the UI from the match.
  await login(page, owner.email);
  await page.goto(`/matches?reportId=${lost.id}`);
  await page.getByRole("link", { name: /View Details/ }).first().click();
  await page.getByRole("link", { name: "Claim This Item" }).click();
  await page.getByLabel(/Why do you believe this item is yours/).fill("My navy Milton bottle – it has a cat sticker near the bottom.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit claim" }).click();
  await expect(page.getByRole("heading", { name: /Claim C-\d+/ })).toBeVisible();
  const claimUrl = page.url();
  await logout(page);

  // Admin rejects with a reason.
  await login(page, E2E.adminEmail, E2E.adminPassword);
  await page.goto(claimUrl.replace("/claims/", "/admin/claims/"));
  await page.getByRole("button", { name: "Start review" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start review" }).click();
  await expect(page.getByText("Claim moved to review.")).toBeVisible();
  await page.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("dialog").getByLabel(/Reason/).fill("No cat sticker on the found bottle");
  await page.getByRole("dialog").getByRole("button", { name: "Reject claim" }).click();
  await expect(page.getByText(/Claim rejected. The claimant/)).toBeVisible();
  await logout(page);

  // Claimant is notified and sees the reason.
  await login(page, owner.email);
  await page.goto("/notifications");
  await expect(page.getByText("Your claim was not approved").first()).toBeVisible();
  await page.goto(claimUrl);
  await expect(page.getByText("Reason: No cat sticker on the found bottle")).toBeVisible();
});

test("Workflow C: two employees claim the same item → only the authorised decision completes recovery", async ({ page }) => {
  const finder = await apiUser("Carl Finder");
  const ids = await catalogIds(finder.ctx);
  const found = await apiReport(finder.ctx, "found", { name: `Silver laptop ${uid()}`, categoryId: ids.electronics, locationId: ids.room2, description: "Silver 14 inch laptop with stickers" });
  const first = await apiUser("Claire First");
  const second = await apiUser("Chris Second");
  const claim = async (u: { ctx: APIRequestContext }, text: string) => {
    const res = await u.ctx.post("/api/claims", { multipart: { data: JSON.stringify({ foundReportId: found.id, explanation: text, declaration: true }) } });
    expect(res.status()).toBe(201);
    return (await res.json()).data as { id: string; ref: string };
  };
  const c1 = await claim(first, "My laptop – serial ends 4471, sticker of a rocket on the lid.");
  const c2 = await claim(second, "I lost a silver laptop in Meeting Room 2 yesterday afternoon.");

  // An employee can never approve (API denies).
  expect((await second.ctx.post(`/api/admin/claims/${c2.id}/approve`, { data: {} })).status()).toBe(403);

  await login(page, E2E.adminEmail, E2E.adminPassword);
  await page.goto("/admin/claims?conflicts=1");
  await expect(page.getByText("Conflict").first()).toBeVisible();

  // Approve the first claim.
  await page.goto(`/admin/claims/${c1.id}`);
  await expect(page.getByText("Conflicting claims")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve claim" }).click();
  await expect(page.getByText(/Claim approved. Record the handover/)).toBeVisible();

  // Approving the second claim is blocked.
  await page.goto(`/admin/claims/${c2.id}`);
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve claim" }).click();
  await expect(page.getByText(/has already been approved for this item/)).toBeVisible();

  // The second claim cannot complete a recovery.
  const bad = await second.ctx.post("/api/admin/recoveries", { data: { claimId: c2.id, handedOverAt: new Date().toISOString(), recipientName: "Chris", identityVerified: true } });
  expect(bad.status()).toBe(403);

  // Handover for the approved claim from the recovery screen.
  await page.goto("/admin/recovery");
  await page.locator(".card", { hasText: found.name }).getByRole("button", { name: "Record handover" }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("dialog").getByRole("button", { name: "Complete handover" }).click();
  await expect(page.getByText(/Handover recorded/)).toBeVisible();

  const status = async (id: string) => (await (await first.ctx.get(`/api/claims/${id}`)).json()).data?.status;
  expect(await status(c1.id)).toBe("COMPLETED");
  const c2Detail = await (await second.ctx.get(`/api/claims/${c2.id}`)).json();
  expect(c2Detail.data.status).toBe("REJECTED");
  const item = await (await finder.ctx.get(`/api/reports/${found.id}`)).json();
  expect(item.data.status).toBe("RETURNED");
});

test("Access control: employees are blocked from admin screens; unknown routes show 404", async ({ page }) => {
  const emp = await apiUser("Eve Employee");
  await login(page, emp.email);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await page.goto("/this/does/not/exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("Session expiry shows the re-authentication dialog and resumes the session", async ({ page, context }) => {
  const emp = await apiUser("Sam Session");
  await login(page, emp.email);
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();
  await context.clearCookies(); // simulate an expired / revoked session
  await page.getByRole("link", { name: "My Claims" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Your session has expired" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Sign in again" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "My Claims" })).toBeVisible();
});

test("Forgot / reset password flow", async ({ page }) => {
  const emp = await apiUser("Rita Reset");
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill(emp.email);
  await page.getByRole("button", { name: "Send reset instructions" }).click();
  await page.getByRole("link", { name: /Continue to reset password/ }).click();
  await page.getByLabel("New password").fill("ResetPassword#2026");
  await page.getByLabel("Confirm password").fill("ResetPassword#2026");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByText("Password reset. Sign in with your new password.")).toBeVisible();
  await login(page, emp.email, "ResetPassword#2026");
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();
});
