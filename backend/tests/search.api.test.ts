import { beforeAll, describe, expect, it } from "vitest";
import type request from "supertest";
import { agentFor, createReport, createUser, isoDaysAgo, resetDb, seedCatalog } from "./helpers.js";

let agent: ReturnType<typeof request.agent>;
let cat: Awaited<ReturnType<typeof seedCatalog>>;

beforeAll(async () => {
  await resetDb();
  cat = await seedCatalog();
  agent = await agentFor(await createUser());
  const other = await agentFor(await createUser());
  await createReport(other, "lost", { name: "Wireless Headphones", brand: "Sony", categoryId: cat.electronics.id, locationId: cat.room2.id, eventDate: isoDaysAgo(2) });
  await createReport(other, "found", { name: "Blue Water Bottle", color: "Blue", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, eventDate: isoDaysAgo(3) });
  await createReport(other, "found", { name: "Laptop Bag", categoryId: cat.bags.id, locationId: cat.parking.id, eventDate: isoDaysAgo(10) });
  for (let i = 0; i < 12; i++) await createReport(other, "lost", { name: `Notebook ${i}`, categoryId: cat.bags.id, locationId: cat.room1.id, eventDate: isoDaysAgo(20) });
});

const list = async (qs: string) => (await agent.get(`/api/reports?${qs}`)).body;

describe("browse & search", () => {
  it("keyword search across name and brand", async () => {
    expect((await list("q=headphones")).data.map((r: { name: string }) => r.name)).toEqual(["Wireless Headphones"]);
    expect((await list("q=sony")).meta.total).toBe(1);
    expect((await list("q=does-not-exist")).meta.total).toBe(0);
  });

  it("search by report reference", async () => {
    const first = (await list("q=headphones")).data[0];
    expect((await list(`q=${first.ref}`)).data[0].id).toBe(first.id);
  });

  it("filters by type and returns per-type counts", async () => {
    const found = await list("type=FOUND");
    expect(found.meta.total).toBe(2);
    expect(found.meta.counts).toEqual({ all: 15, lost: 13, found: 2 });
  });

  it("filters by category and location", async () => {
    expect((await list(`categoryId=${cat.bottles.id}`)).meta.total).toBe(1);
    expect((await list(`locationId=${cat.parking.id}`)).data[0].name).toBe("Laptop Bag");
  });

  it("filters by date range", async () => {
    expect((await list(`dateFrom=${isoDaysAgo(5)}`)).meta.total).toBe(2);
    expect((await list(`dateFrom=${isoDaysAgo(15)}&dateTo=${isoDaysAgo(5)}`)).meta.total).toBe(1);
  });

  it("filters by status", async () => {
    expect((await list("status=OPEN")).meta.total).toBe(15);
    expect((await list("status=RETURNED")).meta.total).toBe(0);
  });

  it("paginates with a consistent envelope", async () => {
    const p1 = await list("pageSize=10&page=1");
    const p2 = await list("pageSize=10&page=2");
    expect(p1.data).toHaveLength(10);
    expect(p2.data).toHaveLength(5);
    expect(p1.meta).toMatchObject({ page: 1, pageSize: 10, total: 15, totalPages: 2 });
    expect(new Set([...p1.data, ...p2.data].map((r: { id: string }) => r.id)).size).toBe(15);
  });

  it("sorts by event date", async () => {
    const r = await list("sort=eventDesc&pageSize=3");
    expect(r.data[0].name).toBe("Wireless Headphones");
  });

  it("rejects invalid query parameters", async () => {
    expect((await agent.get("/api/reports?status=BOGUS")).status).toBe(400);
    expect((await agent.get("/api/reports?pageSize=1000")).status).toBe(400);
  });

  it("never exposes private fields in browse results", async () => {
    const r = await list("pageSize=50");
    for (const item of r.data) {
      expect(item.internalNote).toBeUndefined();
      expect(item.creator?.email).toBeUndefined();
    }
  });
});
