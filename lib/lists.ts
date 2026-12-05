/**
 * Static lists (named, hand-picked sets of leads) and saved views. Server-only.
 */
import type { LeadList, SavedView } from "@prisma/client";
import { prisma } from "./db";
import {
  MAX_LISTS,
  MAX_LIST_NAME,
  MAX_VIEWS,
  MAX_VIEW_NAME,
  UserError,
  cleanName,
  normalizeViewState,
  type ViewState,
} from "./views";

// ── Static lists ─────────────────────────────────────────────────

export async function createList(name: string, leadIds: string[] = []): Promise<{ list: LeadList; added: number }> {
  const clean = cleanName(name, MAX_LIST_NAME);
  if ((await prisma.leadList.count()) >= MAX_LISTS) throw new UserError(`You can have up to ${MAX_LISTS} lists`);
  if (await prisma.leadList.findFirst({ where: { name: clean } })) throw new UserError(`A list called “${clean}” already exists`);
  const list = await prisma.leadList.create({ data: { name: clean } });
  const added = leadIds.length ? await addToList(list.id, leadIds) : 0;
  return { list, added };
}

export async function renameList(id: string, name: string): Promise<LeadList> {
  const clean = cleanName(name, MAX_LIST_NAME);
  const clash = await prisma.leadList.findFirst({ where: { name: clean, id: { not: id } } });
  if (clash) throw new UserError(`A list called “${clean}” already exists`);
  return prisma.leadList.update({ where: { id }, data: { name: clean } });
}

/** Deletes the list only; its leads stay. */
export async function deleteList(id: string): Promise<void> {
  await prisma.leadList.delete({ where: { id } });
}

/** Adds the leads that aren't in the list yet. Returns how many were added. */
export async function addToList(listId: string, leadIds: string[]): Promise<number> {
  const list = await prisma.leadList.findUnique({ where: { id: listId } });
  if (!list) throw new UserError("That list no longer exists");
  const unique = [...new Set(leadIds)];
  const [existing, leads] = await Promise.all([
    prisma.leadListItem.findMany({ where: { listId, leadId: { in: unique } }, select: { leadId: true } }),
    prisma.lead.findMany({ where: { id: { in: unique } }, select: { id: true } }),
  ]);
  const have = new Set(existing.map((e) => e.leadId));
  const toAdd = leads.map((l) => l.id).filter((id) => !have.has(id));
  if (toAdd.length) {
    await prisma.leadListItem.createMany({ data: toAdd.map((leadId) => ({ listId, leadId })) });
    await prisma.leadList.update({ where: { id: listId }, data: { updatedAt: new Date() } });
  }
  return toAdd.length;
}

export async function removeFromList(listId: string, leadIds: string[]): Promise<number> {
  const res = await prisma.leadListItem.deleteMany({ where: { listId, leadId: { in: leadIds } } });
  return res.count;
}

export async function leadLists(leadId: string): Promise<{ id: string; name: string }[]> {
  const items = await prisma.leadListItem.findMany({
    where: { leadId },
    select: { list: { select: { id: true, name: true } } },
    orderBy: { list: { name: "asc" } },
  });
  return items.map((i) => i.list);
}

// ── Saved views ──────────────────────────────────────────────────

export type ViewOption = { id: string; name: string; isDefault: boolean; state: ViewState };

function toOption(v: SavedView): ViewOption {
  let state: unknown = null;
  try {
    state = JSON.parse(v.state);
  } catch {}
  return { id: v.id, name: v.name, isDefault: v.isDefault, state: normalizeViewState(state) };
}

export async function listViews(): Promise<ViewOption[]> {
  return (await prisma.savedView.findMany({ orderBy: { name: "asc" } })).map(toOption);
}

export async function defaultView(): Promise<ViewOption | null> {
  const v = await prisma.savedView.findFirst({ where: { isDefault: true } });
  return v ? toOption(v) : null;
}

export async function createView(name: string, state: unknown, isDefault = false): Promise<ViewOption> {
  const clean = cleanName(name, MAX_VIEW_NAME);
  if ((await prisma.savedView.count()) >= MAX_VIEWS) throw new UserError(`You can have up to ${MAX_VIEWS} views`);
  if (await prisma.savedView.findFirst({ where: { name: clean } })) throw new UserError(`A view called “${clean}” already exists`);
  const json = JSON.stringify(normalizeViewState(state));
  const v = await prisma.$transaction(async (tx) => {
    if (isDefault) await tx.savedView.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    return tx.savedView.create({ data: { name: clean, state: json, isDefault } });
  });
  return toOption(v);
}

export async function updateView(id: string, patch: { name?: string; state?: unknown }): Promise<ViewOption> {
  const data: { name?: string; state?: string } = {};
  if (patch.name !== undefined) {
    data.name = cleanName(patch.name, MAX_VIEW_NAME);
    const clash = await prisma.savedView.findFirst({ where: { name: data.name, id: { not: id } } });
    if (clash) throw new UserError(`A view called “${data.name}” already exists`);
  }
  if (patch.state !== undefined) data.state = JSON.stringify(normalizeViewState(patch.state));
  return toOption(await prisma.savedView.update({ where: { id }, data }));
}

export async function deleteView(id: string): Promise<void> {
  await prisma.savedView.delete({ where: { id } });
}

/** Make one view the Prospects page's starting view; null = start from the built-in default. */
export async function setDefaultView(id: string | null): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.savedView.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    if (id) await tx.savedView.update({ where: { id }, data: { isDefault: true } });
  });
}
