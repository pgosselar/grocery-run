export type ListColor =
  | "theme" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "indigo" | "purple" | "pink" | "brown" | "gray";

/** One store section on one list. Order in the list = the order you walk the store. */
export interface ListSection {
  id: string;
  name: string;
  /** New items whose name contains one of these (lowercase) sort into this section */
  keywords: string[];
}

export interface GroceryList {
  id: string;
  name: string;
  color: ListColor;
  icon: string;
  /** Where this list sits on *your* lists screen (each person orders their own) */
  position: number;
  /** Group items into store sections (Produce, Dairy…) like the Reminders grocery list */
  grouped: boolean;
  sections: ListSection[];
  createdAt: number;
  updatedAt: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  /** Can open the admin screen */
  admin?: boolean;
  prefs: UserPrefs;
}

export interface UserPrefs {
  /** Prices, trip estimates and receipt scanning (beta, off unless turned on) */
  prices?: boolean;
}

export interface Member {
  userId: string;
  name: string;
  role: "owner" | "member";
}

export interface AuthInfo {
  user: User | null;
  google: boolean;
  /** Can someone create an account right now (with the invite link they came with, if any)? */
  signupOpen: boolean;
  /** No accounts exist yet */
  firstRun: boolean;
  /** The server can send email (password reset links) */
  email: boolean;
  /** Recipes can be read from photos (needs Claude) */
  recipePhotos?: boolean;
  /** Where the app lives; an old address shows a "we've moved" screen */
  publicUrl?: string;
}

/** What an invite link shows before you accept it. No `listName`: an invite to the app, not to a list. */
export interface InvitePreview {
  invitedBy: string;
  listName?: string;
  color?: ListColor;
  icon?: string;
  /** App invites: who it's for, to fill in the sign-up form */
  name?: string;
  email?: string;
}

export interface Item {
  id: string;
  listId: string;
  title: string;
  notes: string;
  quantity: string;
  /** Section id on this item's list */
  section: string;
  flagged: boolean;
  completed: boolean;
  completedAt: number | null;
  /** Name of whoever checked it off ("" for items from before this field existed) */
  completedBy?: string;
  completedById?: string;
  position: number;
  addedBy: string;
  addedById?: string;
  createdAt: number;
  updatedAt: number;
}

export type Op =
  | { type: "list.put"; list: GroceryList }
  | { type: "list.delete"; id: string; at: number }
  | { type: "item.put"; item: Item }
  | { type: "item.delete"; id: string; at: number }
  /** Your own order for the lists screen */
  | { type: "list.order"; ids: string[] };

export interface Snapshot {
  lists: GroceryList[];
  items: Item[];
  members: Record<string, Member[]>;
  version: number;
}

export type ServerMessage =
  | { type: "hello"; version: number }
  | { type: "ops"; ops: Op[]; version: number; origin: string }
  /** Something changed that ops can't express (you joined or left a list): fetch a fresh snapshot */
  | { type: "refresh" };

/** One check-off, kept server-side even after the item is cleared or deleted. */
export interface HistoryEntry {
  itemId: string;
  listId: string;
  title: string;
  quantity: string;
  section: string;
  addedBy: string;
  createdAt: number;
  completedBy: string;
  completedById?: string;
  completedAt: number;
}

// ---------- prices & receipts ----------

export type PriceUnit = "each" | "lb" | "kg" | "oz";

/** Something bought from one list's store, as that list knows it. */
export interface Product {
  id: string;
  name: string;
  /** Normalized names that mean this product: its own name and names typed on the list */
  keys: string[];
  priceCents: number | null;
  priceUnit: PriceUnit | null;
  /** What the whole line cost last time (for things sold by weight) */
  paidCents: number | null;
  priceAt: number | null;
  priceSource: "receipt" | "manual" | null;
  timesBought: number;
  lastBoughtAt: number | null;
}

export interface PricePoint {
  priceCents: number;
  unit: PriceUnit;
  paidCents: number | null;
  at: number;
  source: "receipt" | "manual";
  store: string | null;
}

export type ReceiptLineStatus = "known" | "high" | "low" | "new";

export interface ReceiptLine {
  i: number;
  text: string;
  code: string;
  quantity: number;
  weight: number | null;
  weightUnit: PriceUnit | null;
  unitPriceCents: number;
  totalCents: number;
  discountCents: number;
  /** The product name to save it under (editable on review) */
  name: string;
  productId: string | null;
  /** How it was on the list, if it matched something there ("chocolate milk") */
  itemTitle: string | null;
  status: ReceiptLineStatus;
  skip?: boolean;
}

/** "reading": Claude is still on it (a minute or two); "failed": it couldn't be, and can be tried again. */
export type ReceiptStatus = "reading" | "failed" | "review" | "saved";

export interface Receipt {
  id: string;
  listId: string;
  store: string;
  purchasedAt: number | null;
  subtotalCents: number | null;
  totalCents: number | null;
  status: ReceiptStatus;
  /** Why it couldn't be read, when it's "failed" */
  error?: string | null;
  lines: ReceiptLine[];
  /** Fees, deposits and anything else that isn't a grocery */
  other: { text: string; totalCents: number }[];
  photos: number;
  uploadedBy: string;
  createdAt: number;
  /** An already-saved receipt from the same store, time and total: probably this one again */
  duplicateOf?: string | null;
}

export interface ReceiptSummary {
  id: string;
  store: string;
  purchasedAt: number | null;
  totalCents: number | null;
  status: ReceiptStatus;
  error?: string | null;
  items: number;
  photos: number;
  uploadedBy: string;
  /** Who took it, by name */
  uploaderName: string;
  createdAt: number;
}

/** One cleaned-up ingredient, ready to become a grocery item. */
export interface ParsedIngredient {
  /** The recipe line(s) it came from, for the preview */
  original: string;
  title: string;
  quantity: string;
  notes: string;
  section: string;
  /** Pantry staple (salt, oil, water…) — starts unticked in the preview */
  staple: boolean;
}

export interface RecipeImport {
  name: string;
  url: string | null;
  image: string | null;
  servings: string | null;
  ingredients: ParsedIngredient[];
  cleanedBy: "claude" | "rules";
  warning?: string;
  /** The whole recipe, ready to save to the recipe box. Absent when re-adding a saved recipe. */
  draft?: RecipeDraft;
  /** A saved recipe from the same link that this person can already see */
  existingId?: string | null;
}

/** One line of a recipe's ingredients or steps. Headings group what follows ("For the sauce"). */
export interface RecipeLine {
  text: string;
  heading?: boolean;
}

/** A cleaned-up shopping item kept with a saved recipe, so re-adding it needs no second cleanup. */
export interface ShoppingItem {
  original: string;
  title: string;
  quantity: string;
  notes: string;
  staple: boolean;
  /** Name of the section it was sorted into when imported; a hint for other lists with the same section */
  sectionHint?: string;
}

/** Everything about a recipe that its people can see and edit. */
export interface RecipeDraft {
  title: string;
  url: string | null;
  siteName: string | null;
  author: string | null;
  image: string | null;
  description: string;
  servings: string | null;
  times: { prep?: string; cook?: string; total?: string };
  ingredients: RecipeLine[];
  steps: RecipeLine[];
  notes: string;
  /** null after the ingredients were edited; rebuilt the next time it's added to a list */
  shopping: ShoppingItem[] | null;
}

export interface Recipe extends RecipeDraft {
  id: string;
  createdById: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  /** The lists it's tagged with that this person is on */
  lists: string[];
  /** Whether this person saved it (and so may delete it) */
  mine: boolean;
  /** A photo of the finished dish someone here took. Shown instead of the source site's image. */
  photo: DishPhoto | null;
  /** Everyone's stars, highest first; `me` marks this person's */
  ratings: { name: string; stars: number; me: boolean }[];
  comments: RecipeComment[];
  /** Null when no kitchen screen would show it; else the last day it was sent to one ("2026-12-28"), if ever */
  kitchen?: { day: string | null } | null;
}

/** A kitchen screen (TECHO5's Mealie add-on) that shows its owner's recipes and lists. */
export interface Screen {
  id: string;
  name: string;
  createdAt: number;
  lastSeen: number | null;
}

/** What to type into a new screen's settings. The token is only ever shown this once. */
export interface NewScreen {
  screen: Screen;
  address: string;
  token: string;
}

export interface RecipeComment {
  id: string;
  by: string;
  text: string;
  at: number;
  /** Whether this person wrote it (and so may delete it) */
  mine: boolean;
}

export interface DishPhoto {
  url: string;
  thumb: string;
  addedBy: string;
  addedAt: number;
}

export interface RecipeSummary {
  id: string;
  title: string;
  /** The dish photo's thumbnail if there is one, else the source site's image */
  image: string | null;
  siteName: string | null;
  totalTime: string | null;
  lists: string[];
  updatedAt: number;
  /** Average stars, or null if nobody has rated it */
  rating: number | null;
}

// ---------- admin ----------

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  signIn: ("password" | "google")[];
  admin: boolean;
  joinedAt: number;
  invitedBy: string | null;
  /** Last time any of their devices talked to the server (to within an hour) */
  lastActive: number | null;
  devices: number;
  listsOwned: number;
  listsShared: number;
  itemsAdded: number;
  itemsAddedWeek: number;
  checkedOff: number;
  checkedOffWeek: number;
  recipes: number;
  photos: number;
}

export interface AdminInvite {
  token: string;
  url: string;
  name: string;
  email: string | null;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  usedBy: { id: string; name: string } | null;
  usedAt: number | null;
}

/** What a Claude call was for */
export type ClaudeUse = "recipe-link" | "recipe-paste" | "recipe-photo" | "recipe-readd" | "receipt";

export interface UsageSum {
  calls: number;
  /** Tokens in, including cached ones */
  input: number;
  output: number;
  /** Estimated dollars */
  cost: number;
}

export interface AdminUsage {
  /** The last 30 days */
  month: UsageSum;
  allTime: UsageSum;
  byUse: (UsageSum & { key: string })[];
  byUser: (UsageSum & { key: string })[];
  byList: (UsageSum & { key: string })[];
  recent: { at: number; use: ClaudeUse; model: string; who: string; list: string | null; input: number; output: number; cost: number | null; ok: boolean; ms: number | null }[];
}

export interface AdminOverview {
  users: AdminUser[];
  usage: AdminUsage;
  invites: AdminInvite[];
  totals: {
    users: number;
    activeWeek: number;
    lists: number;
    openItems: number;
    itemsAddedWeek: number;
    checkedOffWeek: number;
    recipes: number;
    photos: number;
  };
  server: {
    email: boolean;
    dbBytes: number;
    backups: { ok: boolean; lastBackup: string | null; problems: string[]; mirror: boolean };
  };
}
