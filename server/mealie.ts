// Just enough of Mealie's API (https://mealie.io) for TECHO5's Mealie add-on to show Lane Nine on a kitchen
// screen: https://github.com/nachtschatt3n/techo5-mealie. Its address there is <this server>/api/mealie.
//
// The add-on reads the shopping lists, a week's plan and one recipe at a time, and writes one thing: whether
// an item is checked off. Nothing else is here, so that's all a screen's token can do.
import { timingSafeEqual } from "node:crypto";
import express, { type Request, type Response, type Router } from "express";
import type { GroceryList, Item, Op, Recipe, RecipeLine } from "../shared/types.ts";
import { parseMinutes } from "../shared/time.ts";
import { type Actor, itemById, itemsOf, listById, roleOf, snapshot } from "./db.ts";
import { sign } from "./auth.ts";
import { isDay, planned, screenUser } from "./kitchen.ts";
import { dishPhotoBytes, recipeFor, recipePicture } from "./recipes.ts";
import { fetchImage } from "./recipe/fetch.ts";

// The add-on wants 2.0 or later; the rest shows on its Test button.
const VERSION = "3.30.0+lane-nine";
/** Checked-off items stay under "Done" on the screen this long. */
const DONE_MS = 24 * 3600_000;

const page = <T>(items: T[]) => ({ page: 1, perPage: -1, total: items.length, totalPages: 1, items });
const missing = (res: Response) => res.status(404).json({ detail: "Not found" });
const actorOf = (res: Response) => res.locals.actor as Actor;

// ---------- shopping lists ----------

const label = (list: GroceryList, section: string) => {
  const s = list.grouped ? list.sections.find((x) => x.id === section) : undefined;
  return s ? { id: s.id, name: s.name, color: null } : null;
};

const listSummary = (l: GroceryList) => ({
  id: l.id,
  name: l.name,
  // The order this store is walked in.
  labelSettings: l.grouped ? l.sections.map((s, position) => ({ labelId: s.id, position, label: label(l, s.id) })) : [],
});

const listItem = (i: Item, l: GroceryList) => ({
  id: i.id,
  shoppingListId: i.listId,
  checked: i.completed,
  position: i.position,
  quantity: 1,
  note: i.notes,
  display: [i.quantity, i.title].filter(Boolean).join(" "),
  label: label(l, i.section),
  createdAt: new Date(i.createdAt).toISOString(),
});

function getLists(_req: Request, res: Response) {
  const lists = snapshot(actorOf(res).id).lists.sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  res.json(page(lists.map(listSummary)));
}

function getList(req: Request, res: Response) {
  const id = String(req.params.id);
  const list = roleOf(id, actorOf(res).id) ? listById(id) : null;
  if (!list) return missing(res);
  const since = Date.now() - DONE_MS;
  const items = itemsOf(id).filter((i) => !i.completed || (i.completedAt ?? 0) > since);
  res.json({ ...listSummary(list), listItems: items.map((i) => listItem(i, list)) });
}

function getItem(req: Request, res: Response) {
  const item = itemById(String(req.params.id));
  const list = item && roleOf(item.listId, actorOf(res).id) ? listById(item.listId) : null;
  if (!item || !list) return missing(res);
  res.json(listItem(item, list));
}

/** Mealie replaces whole items here. Only the check is taken; everything else about them is edited in the app. */
const putItems = (apply: (actor: Actor, ops: Op[]) => void) => (req: Request, res: Response) => {
  if (!Array.isArray(req.body)) return res.status(422).json({ detail: "Expected a list of items" });
  const ops: Op[] = [];
  for (const { id, checked } of req.body.slice(0, 200).map((x: unknown) => (x ?? {}) as { id?: unknown; checked?: unknown })) {
    const item = typeof id === "string" ? itemById(id) : null;
    if (!item || typeof checked !== "boolean" || item.completed === checked) continue;
    // Last write wins, so never look older than the change it's based on (a phone's clock can run ahead).
    const at = Math.max(Date.now(), item.updatedAt + 1);
    ops.push({ type: "item.put", item: { ...item, completed: checked, completedAt: checked ? at : null, updatedAt: at } });
  }
  // applyOps drops items on lists this person isn't on, and fills in who checked them off.
  if (ops.length) apply(actorOf(res), ops);
  res.json({ createdItems: [], updatedItems: [], deletedItems: [] });
};

// ---------- recipes ----------

/** Changes with the picture and can't be guessed: the add-on fetches pictures without its token, as Mealie allows. */
function pictureKey(id: string): string | null {
  const p = recipePicture(id);
  return p ? sign(`recipe-picture:${id}:${p.takenAt ?? p.url}`).slice(0, 32) : null;
}

/** "4", "4 servings", "4-6 people" → 4. Anything else ("24 cookies") isn't a number of servings: 0. */
function servings(text: string | null): number {
  const m = text?.match(/^\s*(?:serves\s+)?(\d{1,3})(?:\s*(?:-|–|to)\s*\d{1,3})?\s*(?:servings?|people|persons?|portions?)?\s*$/i);
  return m ? Number(m[1]) : 0;
}

const recipeSummary = (r: Recipe) => ({
  id: r.id,
  slug: r.id,
  name: r.title,
  image: pictureKey(r.id),
  recipeServings: servings(r.servings),
  recipeYieldQuantity: 0,
  recipeYield: r.servings ?? "",
  totalTimeSeconds: (parseMinutes(r.times.total) ?? 0) * 60,
  description: r.description,
});

/** Lines without their headings, each with the heading it comes under and whether it's the first one there. */
function underHeadings(lines: RecipeLine[]) {
  let heading = "";
  let first = false;
  return lines.flatMap((l, i) => {
    if (l.heading) {
      heading = l.text;
      first = true;
      return [];
    }
    const out = { i, text: l.text, heading, first };
    first = false;
    return [out];
  });
}

const fullRecipe = (r: Recipe) => ({
  ...recipeSummary(r),
  // Lines are kept as written, with no amount to multiply: the screen says so if the servings are changed.
  recipeIngredient: underHeadings(r.ingredients).map((l) => ({
    referenceId: `i${l.i}`,
    title: l.first ? l.heading : "",
    quantity: 0,
    unit: null,
    food: null,
    note: l.text,
    display: l.text,
  })),
  recipeInstructions: underHeadings(r.steps).map((l) => ({
    id: `s${l.i}`,
    title: l.first ? l.heading : "",
    summary: l.heading,
    text: l.text,
    ingredientReferences: [],
  })),
});

function getPlan(req: Request, res: Response) {
  const { start_date: from, end_date: to } = req.query;
  if (!isDay(from) || !isDay(to)) return res.status(422).json({ detail: "start_date and end_date are days" });
  const entries = planned(from, to).flatMap((p) => {
    const r = recipeFor(p.recipeId, actorOf(res).id);
    if (!r) return [];
    // Always dinner: "What are we cooking today?" opens the first dinner, and the newest one sent comes first.
    return [{
      id: p.id, date: p.day, endDate: null, entryType: "dinner", title: "", text: "",
      recipeId: r.id, recipeScale: 1, recipe: recipeSummary(r),
    }];
  });
  res.json(page(entries));
}

function getRecipe(req: Request, res: Response) {
  const r = recipeFor(String(req.params.id), actorOf(res).id);
  return r ? res.json(fullRecipe(r)) : missing(res);
}

/** The dish photo, or the source site's picture passed along (the add-on won't follow a link to another site). */
async function getPicture(req: Request, res: Response) {
  const id = String(req.params.id);
  const key = Buffer.from(pictureKey(id) ?? "");
  const got = Buffer.from(String(req.query.v ?? ""));
  if (!key.length || got.length !== key.length || !timingSafeEqual(got, key)) return missing(res);
  const dish = dishPhotoBytes(id, String(req.params.file).startsWith("tiny-") ? "thumb" : "full");
  res.set({ "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" });
  if (dish) return res.type("image/jpeg").send(dish);
  try {
    const img = await fetchImage(recipePicture(id)!.url!);
    res.type(img.type).send(img.bytes);
  } catch {
    // The site is down, blocks us, or sent something that isn't a picture: the screen shows the name instead.
    res.removeHeader("Cache-Control");
    missing(res);
  }
}

// ---------- routes ----------

/** `apply` makes changes the way the app does, so phones hear about them right away. */
export function mealieApi(apply: (actor: Actor, ops: Op[]) => void): Router {
  const r = express.Router();
  r.get("/api/app/about", (_req, res) => void res.json({ version: VERSION }));
  r.get("/api/media/recipes/:id/images/:file", getPicture);
  r.use((req, res, next) => {
    const user = screenUser(req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1] ?? "");
    if (!user) return void res.status(401).json({ detail: "Not authenticated" });
    res.locals.actor = user;
    next();
  });
  r.get("/api/households/shopping/lists", getLists);
  r.get("/api/households/shopping/lists/:id", getList);
  r.get("/api/households/shopping/items/:id", getItem);
  r.put("/api/households/shopping/items", putItems(apply));
  r.get("/api/households/mealplans", getPlan);
  r.get("/api/recipes/:id", getRecipe);
  r.use((_req, res) => void missing(res));
  return r;
}
