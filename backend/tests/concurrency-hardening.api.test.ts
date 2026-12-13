import { beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import type { Response } from "supertest";
import { prisma } from "../src/config/prisma.js";
import { reclaimStaleJobs, STALE_JOB_MS } from "../src/services/matching/match.service.js";
import { agentFor, createClaim, createReport, createUser, pngBuffer, resetDb, runMatching, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Deterministic race: hold the report's row lock in another transaction (as an in-flight claim submission
 * would), send the request so it passes its early checks and blocks on the lock, then commit `change`
 * and release. The request must see the committed change and refuse.
 */
async function raceAgainst(reportId: string, change: (tx: Prisma.TransactionClient) => Promise<unknown>, send: () => Promise<Response>) {
  let locked!: () => void;
  let release!: () => void;
  const isLocked = new Promise<void>((r) => (locked = r));
  const gate = new Promise<void>((r) => (release = r));
  const holder = prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ItemReport" WHERE id = ${reportId}::uuid FOR UPDATE`;
    locked();
    await gate;
    await change(tx);
  }, { timeout: 20_000 });
  await isLocked;
  const pending = send();
  await sleep(500); // let the request get past its pre-checks and wait on the lock
  release();
  await holder;
  return pending;
}

async function setup() {
  const finder = await createUser("EMPLOYEE", { displayName: "Finder" });
  const claimant = await createUser("EMPLOYEE", { displayName: "Claimant" });
  const admin = await createUser("ADMIN", { displayName: "Desk Admin" });
  const [finderA, claimantA, adminA] = await Promise.all([agentFor(finder), agentFor(claimant), agentFor(admin)]);
  const found = await createReport(finderA, "found", { name: "Black headphones", categoryId: cat.electronics.id, locationId: cat.room2.id });
  const insertClaim = (tx: Prisma.TransactionClient) => tx.claim.create({ data: { foundReportId: found.id, claimantId: claimant.id, explanation: "Mine – initials under the left ear cup." } });
  return { finder, claimant, admin, finderA, claimantA, adminA, found, insertClaim };
}

describe("report changes cannot race a claim", () => {
  it("an edit that started before a claim committed is refused once the claim lands", async () => {
    const { finderA, found, insertClaim } = await setup();
    const res = await raceAgainst(found.id, insertClaim, () => finderA.patch(`/api/reports/${found.id}`).field("data", JSON.stringify({ name: "Edited name" })).then((r) => r));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("LOCKED_BY_CLAIM");
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).name).toBe("Black headphones");
  });

  it("a withdrawal is refused if a claim commits first", async () => {
    const { finderA, found, insertClaim } = await setup();
    const res = await raceAgainst(found.id, insertClaim, () => finderA.post(`/api/reports/${found.id}/withdraw`).send({}).then((r) => r));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("LOCKED_BY_CLAIM");
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("OPEN");
  });

  it("an admin status change is refused if a claim commits first", async () => {
    const { adminA, found, insertClaim } = await setup();
    const res = await raceAgainst(found.id, insertClaim, () => adminA.post(`/api/admin/reports/${found.id}/status`).send({ status: "CLOSED", reason: "Duplicate report" }).then((r) => r));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("LOCKED_BY_CLAIM");
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("OPEN");
  });

  it("evidence is refused if the claim was decided while the upload was in flight", async () => {
    const { claimantA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    const res = await raceAgainst(
      found.id,
      (tx) => tx.claim.update({ where: { id: claim.id }, data: { status: "WITHDRAWN", withdrawnAt: new Date() } }),
      async () => claimantA.post(`/api/claims/${claim.id}/evidence`).attach("evidence", await pngBuffer(), { filename: "photo.png", contentType: "image/png" }).then((r) => r),
    );
    expect(res.status).toBe(409);
    expect(await prisma.fileAsset.count({ where: { claimId: claim.id } })).toBe(0);
  });

  it("uncontended edits still work", async () => {
    const { finderA, found } = await setup();
    const res = await finderA.patch(`/api/reports/${found.id}`).field("data", JSON.stringify({ name: "Black over-ear headphones" }));
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Black over-ear headphones");
  });
});

describe("abandoned matching jobs", () => {
  async function runningJob(reportId: string, attempts: number, ageMs: number) {
    const job = await prisma.matchJob.create({ data: { reportId, status: "RUNNING", attempts } });
    // Computed in SQL as UTC: binding a JS Date here would be converted with the database's TimeZone setting.
    await prisma.$executeRaw`UPDATE "MatchJob" SET "updatedAt" = (now() AT TIME ZONE 'UTC') - make_interval(secs => ${ageMs / 1000}::float8) WHERE id = ${job.id}::uuid`;
    return job;
  }

  it("re-queues stale RUNNING jobs, fails exhausted ones and leaves fresh ones alone", async () => {
    const { found } = await setup();
    await runMatching(); // clear the job queued by report creation
    const stale = await runningJob(found.id, 1, STALE_JOB_MS + 60_000);
    const exhausted = await runningJob(found.id, 3, STALE_JOB_MS + 60_000);
    const active = await runningJob(found.id, 1, 1_000);

    expect(await reclaimStaleJobs()).toEqual({ retried: 1, failed: 1 });
    expect((await prisma.matchJob.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("PENDING");
    expect((await prisma.matchJob.findUniqueOrThrow({ where: { id: exhausted.id } })).status).toBe("FAILED");
    expect((await prisma.matchJob.findUniqueOrThrow({ where: { id: active.id } })).status).toBe("RUNNING");

    await runMatching(); // the re-queued job is processed and removed
    expect(await prisma.matchJob.findUnique({ where: { id: stale.id } })).toBeNull();
  });
});

describe("item images without a report", () => {
  it("are visible only to the uploader and admins", async () => {
    const owner = await createUser();
    const ownerA = await agentFor(owner);
    const report = await createReport(ownerA, "found", { name: "Blue bottle", categoryId: cat.bottles.id, locationId: cat.cafeteria.id }, [await pngBuffer()]);
    const image = await prisma.fileAsset.findFirstOrThrow({ where: { reportId: report.id } });
    await prisma.fileAsset.update({ where: { id: image.id }, data: { reportId: null } });

    const stranger = await agentFor(await createUser());
    const admin = await agentFor(await createUser("ADMIN"));
    expect((await stranger.get(`/api/files/${image.id}`)).status).toBe(404);
    expect((await ownerA.get(`/api/files/${image.id}`)).status).toBe(200);
    expect((await admin.get(`/api/files/${image.id}`)).status).toBe(200);
  });
});
