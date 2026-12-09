import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { audit, diff, pick } from "./audit.service.js";

type Viewer = { id: string };
type CategoryInput = { name: string; description?: string | null; isActive?: boolean };
type LocationInput = { name: string; building?: string | null; floor?: string | null; isActive?: boolean };

export async function listCategories(includeInactive: boolean) {
  const rows = await prisma.category.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: { name: "asc" }, include: { _count: { select: { reports: true } } } });
  return rows.map(({ _count, ...c }) => ({ ...c, usageCount: _count.reports }));
}

export async function listLocations(includeInactive: boolean) {
  const rows = await prisma.location.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ building: "asc" }, { name: "asc" }], include: { _count: { select: { reports: true } } } });
  return rows.map(({ _count, ...l }) => ({ ...l, usageCount: _count.reports }));
}

async function assertUniqueName(model: "category" | "location", name: string, exceptId?: string) {
  const existing = model === "category"
    ? await prisma.category.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } })
    : await prisma.location.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (existing) throw new HttpError(409, "DUPLICATE", `A ${model} named "${name}" already exists`);
}

export async function createCategory(actor: Viewer, input: CategoryInput, ip?: string) {
  await assertUniqueName("category", input.name);
  const c = await prisma.category.create({ data: { name: input.name, description: input.description ?? null, isActive: input.isActive ?? true } });
  await audit({ actorId: actor.id, action: "CATEGORY_CREATED", targetType: "Category", targetId: c.id, after: pick(c, ["name", "description", "isActive"]), ipAddress: ip });
  return c;
}

export async function updateCategory(actor: Viewer, id: string, input: Partial<CategoryInput>, ip?: string) {
  const before = await prisma.category.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, "NOT_FOUND", "Category not found");
  if (input.name) await assertUniqueName("category", input.name, id);
  const after = await prisma.category.update({ where: { id }, data: input });
  const d = diff(pick(before, ["name", "description", "isActive"]), pick(after, ["name", "description", "isActive"]));
  if (d.changed) await audit({ actorId: actor.id, action: input.isActive === false && before.isActive ? "CATEGORY_DEACTIVATED" : "CATEGORY_UPDATED", targetType: "Category", targetId: id, before: d.before, after: d.after, ipAddress: ip });
  return after;
}

/** Hard delete only when nothing references the category; otherwise deactivate instead. */
export async function deleteCategory(actor: Viewer, id: string, ip?: string) {
  const c = await prisma.category.findUnique({ where: { id }, include: { _count: { select: { reports: true } } } });
  if (!c) throw new HttpError(404, "NOT_FOUND", "Category not found");
  if (c._count.reports > 0) throw new HttpError(409, "IN_USE", `This category is used by ${c._count.reports} report(s). Deactivate it instead.`);
  await prisma.category.delete({ where: { id } });
  await audit({ actorId: actor.id, action: "CATEGORY_DELETED", targetType: "Category", targetId: id, before: pick(c, ["name"]), ipAddress: ip });
}

export async function createLocation(actor: Viewer, input: LocationInput, ip?: string) {
  await assertUniqueName("location", input.name);
  const l = await prisma.location.create({ data: { name: input.name, building: input.building ?? null, floor: input.floor ?? null, isActive: input.isActive ?? true } });
  await audit({ actorId: actor.id, action: "LOCATION_CREATED", targetType: "Location", targetId: l.id, after: pick(l, ["name", "building", "floor", "isActive"]), ipAddress: ip });
  return l;
}

export async function updateLocation(actor: Viewer, id: string, input: Partial<LocationInput>, ip?: string) {
  const before = await prisma.location.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, "NOT_FOUND", "Location not found");
  if (input.name) await assertUniqueName("location", input.name, id);
  const after = await prisma.location.update({ where: { id }, data: input });
  const d = diff(pick(before, ["name", "building", "floor", "isActive"]), pick(after, ["name", "building", "floor", "isActive"]));
  if (d.changed) await audit({ actorId: actor.id, action: input.isActive === false && before.isActive ? "LOCATION_DEACTIVATED" : "LOCATION_UPDATED", targetType: "Location", targetId: id, before: d.before, after: d.after, ipAddress: ip });
  return after;
}

export async function deleteLocation(actor: Viewer, id: string, ip?: string) {
  const l = await prisma.location.findUnique({ where: { id }, include: { _count: { select: { reports: true } } } });
  if (!l) throw new HttpError(404, "NOT_FOUND", "Location not found");
  if (l._count.reports > 0) throw new HttpError(409, "IN_USE", `This location is used by ${l._count.reports} report(s). Deactivate it instead.`);
  await prisma.location.delete({ where: { id } });
  await audit({ actorId: actor.id, action: "LOCATION_DELETED", targetType: "Location", targetId: id, before: pick(l, ["name"]), ipAddress: ip });
}
