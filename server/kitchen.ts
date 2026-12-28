// Kitchen screens: the tokens they sign in with, and the day-by-day plan of recipes sent to them.
// What a screen reads with its token is in mealie.ts.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { NewScreen, Recipe, Screen } from "../shared/types.ts";
import { db } from "./db.ts";
import { currentUser, origin } from "./auth.ts";

// ---------- screens ----------

const MAX_SCREENS = 20;
const insertScreen = db.prepare("INSERT INTO screens(id, token_hash, user_id, name, created_at) VALUES(?, ?, ?, ?, ?)");
const screensOf = db.prepare(
  "SELECT id, name, created_at AS createdAt, last_seen AS lastSeen FROM screens WHERE user_id = ? ORDER BY created_at",
);
const deleteScreen = db.prepare("DELETE FROM screens WHERE id = ? AND user_id = ?");
const deleteScreens = db.prepare("DELETE FROM screens WHERE user_id = ?");
const screenByToken = db.prepare(`
  SELECT s.id, s.last_seen, u.id AS user_id, u.name AS user_name FROM screens s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ?
`);
const touchScreen = db.prepare("UPDATE screens SET last_seen = ? WHERE id = ?");

const sha = (t: string) => createHash("sha256").update(t).digest("base64url");

/** Whose screen this token is from, or null. */
export function screenUser(token: string): { id: string; name: string } | null {
  const row = screenByToken.get(sha(token)) as
    | { id: string; last_seen: number | null; user_id: string; user_name: string }
    | undefined;
  if (!row) return null;
  // Screens poll all day; note that they're alive at most every few minutes.
  const t = Date.now();
  if (t - (row.last_seen ?? 0) > 5 * 60_000) touchScreen.run(t, row.id);
  return { id: row.user_id, name: row.user_name };
}

export function removeAllScreens(userId: string) {
  deleteScreens.run(userId);
}

export function getScreens(_req: Request, res: Response) {
  res.json(screensOf.all(currentUser(res).id));
}

export function addScreen(req: Request, res: Response) {
  const user = currentUser(res);
  const raw = (req.body ?? {}).name;
  const name = (typeof raw === "string" && raw.trim().slice(0, 40)) || "Kitchen";
  if (screensOf.all(user.id).length >= MAX_SCREENS) return res.status(400).json({ error: "That's a lot of screens. Remove one first." });
  const screen: Screen = { id: randomUUID(), name, createdAt: Date.now(), lastSeen: null };
  const token = randomBytes(32).toString("base64url");
  insertScreen.run(screen.id, sha(token), user.id, name, screen.createdAt);
  const body: NewScreen = { screen, address: `${origin(req)}/api/mealie`, token };
  res.json(body);
}

export function removeScreen(req: Request, res: Response) {
  if (!Number(deleteScreen.run(String(req.params.id), currentUser(res).id).changes)) {
    return res.status(404).json({ error: "That screen is already gone." });
  }
  res.json({ ok: true });
}

// ---------- the plan ----------

const KEEP_DAYS = 30;
const putPlan = db.prepare(`
  INSERT INTO kitchen_plan(recipe_id, day, added_by, added_at) VALUES(?, ?, ?, ?)
  ON CONFLICT(recipe_id, day) DO UPDATE SET added_by = excluded.added_by, added_at = excluded.added_at
`);
const deletePlan = db.prepare("DELETE FROM kitchen_plan WHERE recipe_id = ? AND day = ?");
const prunePlan = db.prepare("DELETE FROM kitchen_plan WHERE added_at < ?");
const lastDay = db.prepare("SELECT MAX(day) AS day FROM kitchen_plan WHERE recipe_id = ?");
const planBetween = db.prepare(
  "SELECT id, recipe_id AS recipeId, day FROM kitchen_plan WHERE day BETWEEN ? AND ? ORDER BY day, added_at DESC",
);
/** Is there a screen whose owner can see this recipe? (The same rule as VISIBLE in recipes.ts.) */
const hasScreen = db.prepare(`
  SELECT 1 FROM screens s JOIN recipes r ON r.id = ?
  WHERE r.created_by = s.user_id OR EXISTS (
    SELECT 1 FROM recipe_lists rl JOIN members m ON m.list_id = rl.list_id
    WHERE rl.recipe_id = r.id AND m.user_id = s.user_id)
  LIMIT 1
`);

export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function kitchenFor(recipeId: string): NonNullable<Recipe["kitchen"]> | null {
  return hasScreen.get(recipeId) ? { day: (lastDay.get(recipeId) as { day: string | null }).day } : null;
}

export function planRecipe(recipeId: string, day: string, userId: string) {
  const t = Date.now();
  prunePlan.run(t - KEEP_DAYS * 864e5);
  putPlan.run(recipeId, day, userId, t);
}

export function unplanRecipe(recipeId: string, day: string) {
  deletePlan.run(recipeId, day);
}

/** Everything planned in a range of days, newest first within a day. Callers check who can see what. */
export function planned(from: string, to: string) {
  return planBetween.all(from, to) as { id: number; recipeId: string; day: string }[];
}

// ---------- opening it right away ----------

/**
 * Screens only re-read the plan every few minutes. With KITCHEN_WEBHOOK_URL set to a Home Assistant webhook,
 * an automation there can open the recipe on the screen the moment it's sent (see the README).
 */
export function tellKitchen(recipeId: string) {
  const url = process.env.KITCHEN_WEBHOOK_URL;
  if (!url) return;
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipe: recipeId }),
    signal: AbortSignal.timeout(5000),
  })
    .then((r) => {
      if (!r.ok) console.error(`Kitchen webhook answered ${r.status}`);
    })
    // The address holds the webhook's secret, so log only what went wrong.
    .catch((err) => console.error("Kitchen webhook failed:", err instanceof Error ? err.name : "unknown error"));
}
