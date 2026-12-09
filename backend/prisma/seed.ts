/**
 * FindIt seed.
 *  - Always: initial Super Admin (FR-AUTH-08, from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD), categories, locations.
 *  - When SEED_DEMO_DATA=true (development only): demo employees, an admin, reports, matches, a claim.
 * Demo content is illustrative development data – it is not the mockup's sample data.
 */
import "dotenv/config";
import argon2 from "argon2";
import sharp from "sharp";
import { PrismaClient, type ReportType } from "@prisma/client";

const prisma = new PrismaClient();

const CATEGORIES: [string, string][] = [
  ["Electronics", "Phones, laptops, headphones, chargers, gadgets"],
  ["Bags & Luggage", "Backpacks, laptop bags, handbags, pouches"],
  ["Bottles & Containers", "Water bottles, flasks, lunch boxes, mugs"],
  ["Accessories", "Glasses, watches, jewellery, umbrellas"],
  ["Documents & Cards", "ID badges, access cards, notebooks, papers"],
  ["Keys", "Keys, key fobs and keyrings"],
  ["Clothing", "Jackets, scarves, caps"],
  ["Wallets & Purses", "Wallets, purses and card holders"],
  ["Other", "Anything that does not fit another category"],
];

const LOCATIONS: [string, string | null, string | null][] = [
  ["Reception", "Main Building", "Ground"],
  ["Cafeteria", "Main Building", "Ground"],
  ["Office Lobby", "Main Building", "Ground"],
  ["Meeting Room 1", "Main Building", "1st"],
  ["Meeting Room 2", "Main Building", "1st"],
  ["Open Workspace – Floor 2", "Main Building", "2nd"],
  ["Gym", "Annex", "Ground"],
  ["Parking Level B1", "Annex", "B1"],
  ["Training Room", "Annex", "1st"],
];

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  if (!email) throw new Error("SUPER_ADMIN_EMAIL is required");
  if (!password || password.startsWith("replace-")) throw new Error("Set a secure SUPER_ADMIN_PASSWORD in backend/.env before seeding");
  if (password.length < 12) console.warn("WARNING: SUPER_ADMIN_PASSWORD is shorter than the 12-character policy. Change it after first sign-in (Account Settings).");

  const superAdmin = await prisma.user.upsert({
    where: { email },
    update: { role: "SUPER_ADMIN", isActive: true },
    create: { email, displayName: "FindIt Super Admin", passwordHash: await argon2.hash(password, { type: argon2.argon2id }), role: "SUPER_ADMIN" },
  });
  await prisma.auditLog.create({ data: { actorId: null, action: "SUPER_ADMIN_SEEDED", targetType: "User", targetId: superAdmin.id, after: { email } } });

  for (const [name, description] of CATEGORIES) await prisma.category.upsert({ where: { name }, update: {}, create: { name, description } });
  for (const [name, building, floor] of LOCATIONS) await prisma.location.upsert({ where: { name }, update: {}, create: { name, building, floor } });
  console.log(`Seeded Super Admin (${email}), ${CATEGORIES.length} categories, ${LOCATIONS.length} locations.`);

  if (process.env.SEED_DEMO_DATA === "true" && process.env.NODE_ENV !== "production") await seedDemo();
}

async function demoImage(label: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fb"/><stop offset="1" stop-color="#dbe7f6"/></linearGradient></defs>
    <rect width="640" height="480" fill="url(#g)"/>
    <ellipse cx="320" cy="400" rx="170" ry="22" fill="#000" opacity="0.08"/>
    <rect x="210" y="110" width="220" height="270" rx="40" fill="${color}"/>
    <rect x="245" y="140" width="40" height="200" rx="18" fill="#fff" opacity="0.18"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function seedDemo() {
  const { storeUpload } = await import("../src/services/storage.service.js");
  const { processPendingJobs, reportFingerprint } = await import("../src/services/matching/match.service.js");
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "FindItDemo@2026!";
  const hash = await argon2.hash(demoPassword, { type: argon2.argon2id });

  const people = [
    { email: "admin.desk@findit.local", displayName: "Priya Nair", department: "Facilities", role: "ADMIN" as const },
    { email: "arjun.mehta@findit.local", displayName: "Arjun Mehta", department: "Engineering", role: "EMPLOYEE" as const },
    { email: "sara.thomas@findit.local", displayName: "Sara Thomas", department: "Finance", role: "EMPLOYEE" as const },
    { email: "rahul.verma@findit.local", displayName: "Rahul Verma", department: "Sales", role: "EMPLOYEE" as const },
    { email: "neha.kapoor@findit.local", displayName: "Neha Kapoor", department: "HR", role: "EMPLOYEE" as const },
  ];
  const users: Record<string, string> = {};
  for (const p of people) {
    const u = await prisma.user.upsert({ where: { email: p.email }, update: {}, create: { ...p, passwordHash: hash } });
    users[p.email.split(".")[0]] = u.id;
  }
  if ((await prisma.itemReport.count()) > 0) {
    console.log("Demo reports already exist – skipping demo report creation.");
    return;
  }

  const cat = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.name, c.id]));
  const loc = Object.fromEntries((await prisma.location.findMany()).map((l) => [l.name, l.id]));
  const day = (offset: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - offset);
    return d;
  };

  type Demo = { type: ReportType; by: string; name: string; category: string; location: string; daysAgo: number; time?: string; description: string; brand?: string; color?: string; marks?: string; extra?: string; image?: string };
  const demos: Demo[] = [
    { type: "LOST", by: "arjun", name: "Wireless Headphones", category: "Electronics", location: "Meeting Room 2", daysAgo: 2, time: "15:30", description: "Black over-ear wireless headphones in a grey zip case. Left after the sprint review.", brand: "Sony", color: "Black", marks: "Small scratch on the right ear cup, initials AM inside the case", image: "#1f2933" },
    { type: "FOUND", by: "sara", name: "Black headphones", category: "Electronics", location: "Meeting Room 2", daysAgo: 2, time: "17:10", description: "Over-ear headphones found on the conference table in a grey case.", brand: "Sony", color: "Black", marks: "Scratch on one ear cup, letters written inside case", image: "#243b53" },
    { type: "FOUND", by: "rahul", name: "Headset", category: "Electronics", location: "Meeting Room 1", daysAgo: 3, time: "11:00", description: "Wired office headset with microphone, black.", color: "Black", image: "#3e4c59" },
    { type: "LOST", by: "neha", name: "Blue Water Bottle", category: "Bottles & Containers", location: "Cafeteria", daysAgo: 3, time: "13:00", description: "Navy blue insulated steel water bottle with a bamboo lid.", brand: "Milton", color: "Navy blue", marks: "Sticker of a cat near the bottom", image: "#1d3f8f" },
    { type: "FOUND", by: "arjun", name: "Blue Water Bottle", category: "Bottles & Containers", location: "Cafeteria", daysAgo: 3, time: "14:20", description: "Dark blue steel bottle with wooden lid left near the coffee machine.", color: "Blue", marks: "Has a sticker on it", extra: "Handed to reception at 14:30", image: "#1d4ed8" },
    { type: "FOUND", by: "neha", name: "Laptop Bag", category: "Bags & Luggage", location: "Office Lobby", daysAgo: 4, time: "09:15", description: "Black laptop sleeve bag with shoulder strap, contains a charger.", color: "Black", image: "#111827" },
    { type: "FOUND", by: "sara", name: "Reading Glasses", category: "Accessories", location: "Meeting Room 1", daysAgo: 5, description: "Thin black frame reading glasses in a brown case.", color: "Black", image: "#7c5e3c" },
    { type: "LOST", by: "rahul", name: "Office Access Card", category: "Documents & Cards", location: "Parking Level B1", daysAgo: 1, time: "08:45", description: "White access card on a red lanyard.", color: "White", marks: "Lanyard has company logo", image: "#e5e7eb" },
    { type: "LOST", by: "sara", name: "Silver Car Keys", category: "Keys", location: "Gym", daysAgo: 6, description: "Car key fob with two house keys on a silver ring.", brand: "Honda", color: "Silver", marks: "Red keychain shaped like a heart", image: "#9ca3af" },
    { type: "FOUND", by: "admin", name: "Umbrella", category: "Accessories", location: "Reception", daysAgo: 8, description: "Large green golf umbrella left in the stand.", color: "Green", image: "#15803d" },
  ];

  const ids: string[] = [];
  for (const d of demos) {
    const png = d.image ? await demoImage(d.name, d.image) : null;
    const stored = png ? await storeUpload({ buffer: png, size: png.length, originalname: `${d.name.toLowerCase().replace(/\W+/g, "-")}.png`, mimetype: "image/png" } as Express.Multer.File, "ITEM_IMAGE") : null;
    const data = {
      type: d.type, creatorId: users[d.by], name: d.name, categoryId: cat[d.category], locationId: loc[d.location], description: d.description,
      brand: d.brand ?? null, color: d.color ?? null, identifyingMarks: d.marks ?? null, additionalInfo: d.extra ?? null, eventDate: day(d.daysAgo), approximateTime: d.time ?? null,
    };
    const r = await prisma.itemReport.create({
      data: {
        ...data,
        createdAt: new Date(Date.now() - d.daysAgo * 86_400_000 + 3_600_000),
        matchFingerprint: reportFingerprint({ ...data, imageShas: stored ? [stored.sha256] : [] }),
        images: stored ? { create: [{ kind: "ITEM_IMAGE", uploaderId: users[d.by], storageName: stored.storageName, originalName: stored.originalName, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, sha256: stored.sha256, perceptualHash: stored.perceptualHash }] } : undefined,
      },
    });
    await prisma.matchJob.create({ data: { reportId: r.id } });
    ids.push(r.id);
  }
  await processPendingJobs(100);

  // One pending claim so the admin queue isn't empty.
  const bottleFound = ids[4];
  const bottleLost = ids[3];
  const claim = await prisma.claim.create({ data: { foundReportId: bottleFound, lostReportId: bottleLost, claimantId: users.neha, explanation: "This is my Milton bottle – it has a cat sticker near the base and a small dent on the lid that I can describe." } });
  await prisma.itemReport.update({ where: { id: bottleFound }, data: { status: "UNDER_REVIEW" } });
  await prisma.itemMatch.updateMany({ where: { lostReportId: bottleLost, foundReportId: bottleFound }, data: { status: "CONFIRMED" } });
  await prisma.auditLog.create({ data: { actorId: users.neha, action: "CLAIM_SUBMITTED", targetType: "Claim", targetId: claim.id } });
  const admins = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } });
  await prisma.notification.createMany({ data: admins.map((a) => ({ userId: a.id, type: "CLAIM_SUBMITTED", title: "New claim requires review", message: `A claim was submitted for "Blue Water Bottle".`, entityType: "CLAIM", entityId: claim.id })) });

  console.log(`Seeded demo data: ${people.length} users (password from SEED_DEMO_PASSWORD), ${demos.length} reports, ${await prisma.itemMatch.count()} matches, 1 claim.`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
