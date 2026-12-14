import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { agentFor, createClaim, createReport, createUser, isoDaysAgo, pngBuffer, resetDb, seedCatalog } from "./helpers.js";

/** "Is it one of these?" – found items resembling a lost report that is still being written. */
let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

async function setup() {
  const loser = await createUser("EMPLOYEE", { displayName: "Lena Loser" });
  const finder = await createUser("EMPLOYEE", { displayName: "Finn Finder" });
  const [loserA, finderA] = await Promise.all([agentFor(loser), agentFor(finder)]);
  const bottle = await createReport(finderA, "found", { name: "Blue Water Bottle", color: "Blue", brand: "Milton", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Blue steel bottle with a bamboo lid", identifyingMarks: "initials RK under the lid", eventDate: isoDaysAgo(1) }, [await pngBuffer("#1769d2")]);
  const wallet = await createReport(finderA, "found", { name: "Black leather wallet", color: "Black", categoryId: cat.bags.id, locationId: cat.room1.id, description: "Black leather wallet with cards", eventDate: isoDaysAgo(1) });
  return { loser, finder, loserA, finderA, bottle, wallet };
}

const search = (agent: Awaited<ReturnType<typeof agentFor>>, q: Record<string, string>) => agent.get("/api/reports/similar-found").query(q);

describe("similar found items while reporting a lost item", () => {
  it("suggests a matching found item from the name alone, with a photo and reasons", async () => {
    const { loserA, bottle } = await setup();
    const res = await search(loserA, { name: "blue bottle" });
    expect(res.status).toBe(200);
    const [first] = res.body.data.items;
    expect(first).toMatchObject({ id: bottle.id, ref: bottle.ref, name: "Blue Water Bottle", category: "Bottles", location: "Cafeteria", strength: "strong", alreadyClaimed: false });
    expect(first.imageId).toBeTruthy();
    expect(first.similarity).toBeGreaterThanOrEqual(75);
    expect(first.reasons.length).toBeGreaterThan(0);
    // Unrelated items are not suggested.
    expect(res.body.data.items.map((i: { name: string }) => i.name)).not.toContain("Black leather wallet");
  });

  it("never exposes identifying marks or the finder", async () => {
    const { loserA } = await setup();
    const body = JSON.stringify((await search(loserA, { name: "blue bottle", description: "has initials RK under the lid" })).body);
    expect(body).not.toContain("RK");
    expect(body).not.toContain("Finn");
    expect(body).not.toMatch(/identifyingMarks|creator/);
  });

  it("doesn't penalise fields that haven't been filled in yet, but uses them once they are", async () => {
    const { loserA } = await setup();
    const nameOnly = (await search(loserA, { name: "water bottle" })).body.data.items[0];
    const sameDetails = (await search(loserA, { name: "water bottle", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, eventDate: isoDaysAgo(1) })).body.data.items[0];
    const wrongDetails = (await search(loserA, { name: "water bottle", categoryId: cat.electronics.id, locationId: cat.parking.id, eventDate: isoDaysAgo(1) })).body.data.items[0];
    expect(nameOnly.similarity).toBeGreaterThanOrEqual(55);
    expect(sameDetails.similarity).toBeGreaterThanOrEqual(nameOnly.similarity - 5);
    expect(wrongDetails?.similarity ?? 0).toBeLessThan(sameDetails.similarity);
  });

  it("only offers found items that are still claimable and not the person's own", async () => {
    const { loserA, finderA, finder, bottle } = await setup();
    // Own found report: never suggested to yourself.
    expect((await search(finderA, { name: "blue bottle" })).body.data.items).toHaveLength(0);
    // Lost reports are never suggested.
    await createReport(finderA, "lost", { name: "Blue bottle", categoryId: cat.bottles.id, locationId: cat.cafeteria.id });
    // Returned / withdrawn found items drop out.
    await prisma.itemReport.update({ where: { id: bottle.id }, data: { status: "RETURNED" } });
    expect((await search(loserA, { name: "blue bottle" })).body.data.items).toHaveLength(0);
    await prisma.itemReport.update({ where: { id: bottle.id }, data: { status: "OPEN" } });
    expect((await search(loserA, { name: "blue bottle" })).body.data.items).toHaveLength(1);
    expect(finder.id).toBeTruthy();
  });

  it("ignores items found well before the date it was lost", async () => {
    const { loserA } = await setup();
    expect((await search(loserA, { name: "blue bottle", eventDate: isoDaysAgo(0) })).body.data.items).toHaveLength(1);
    // Found yesterday cannot be the bottle lost "tomorrow" relative to it… use a date 10 days after it was found.
    await prisma.itemReport.updateMany({ where: { type: "FOUND" }, data: { eventDate: new Date(`${isoDaysAgo(20)}T00:00:00Z`) } });
    expect((await search(loserA, { name: "blue bottle", eventDate: isoDaysAgo(1) })).body.data.items).toHaveLength(0);
  });

  it("shows when the person has already claimed an item", async () => {
    const { loserA, bottle } = await setup();
    await createClaim(loserA, bottle.id).expect(201);
    expect((await search(loserA, { name: "blue bottle" })).body.data.items[0]).toMatchObject({ id: bottle.id, alreadyClaimed: true });
  });

  it("needs at least 3 characters and validates ids", async () => {
    const { loserA } = await setup();
    expect((await search(loserA, { name: "bo" })).status).toBe(400);
    expect((await search(loserA, { name: "bottle", categoryId: "not-a-uuid" })).status).toBe(400);
    expect((await search(loserA, { name: "bottle", categoryId: "", locationId: "", eventDate: "" })).status).toBe(200); // empty form fields are fine
  });

  it("requires sign-in", async () => {
    const { default: request } = await import("supertest");
    const { app } = await import("./helpers.js");
    expect((await request(app).get("/api/reports/similar-found?name=bottle")).status).toBe(401);
  });
});
