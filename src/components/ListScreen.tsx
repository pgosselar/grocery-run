import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen, ChefHat, ChevronLeft, Ellipsis, Eye, EyeOff, History, Info, LayoutList, ListOrdered, Plus, Receipt, Rows3, Text, TextSelect, Trash2, UserPlus,
  Users,
} from "lucide-react";
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Item } from "../../shared/types";
import { addItem, clearCompleted, itemHistory, listItems, reorderItems, updateList, useStore } from "@/lib/store";
import { goBack, navigate } from "@/lib/router";
import { LIST_COLORS } from "@/lib/colors";
import { resolveSection, sectionName } from "@/lib/sections";
import { safeStorage, saveStorage } from "@/lib/utils";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemRow } from "./ItemRow";
import { ItemDetail } from "./ItemDetail";
import { ListEditor } from "./ListEditor";
import { HistorySheet } from "./HistorySheet";
import { RecipeImportSheet } from "./RecipeImportSheet";
import { SyncBadge } from "./SyncBadge";
import { ShareSheet } from "./ShareSheet";
import { SectionsSheet } from "./SectionsSheet";
import { MoveSheet } from "./MoveSheet";
import { ReceiptSheet } from "./ReceiptSheet";
import { estimate, itemCost, money, priceLabel, productIndex, useCatalog, usePricesOn } from "@/lib/products";

const LINGER_MS = 1600;

export function ListScreen({ id }: { id: string }) {
  const state = useStore();
  const list = state.lists[id];
  const items = useMemo(() => listItems(state, id), [state.items, id]);
  const history = useMemo(() => itemHistory(state), [state.items]);
  const pricesOn = usePricesOn();
  const catalog = useCatalog(id, pricesOn);
  const findProduct = useMemo(() => productIndex(catalog), [catalog]);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const showKey = `gr.showCompleted.${id}`;
  const [showCompleted, setShowCompletedRaw] = useState(() => safeStorage(showKey, false));
  const setShowCompleted = (v: boolean) => {
    setShowCompletedRaw(v);
    saveStorage(showKey, v);
  };

  const notesKey = `gr.showNotes.${id}`;
  const [showNotes, setShowNotesRaw] = useState(() => safeStorage(notesKey, true));
  const setShowNotes = (v: boolean) => {
    setShowNotesRaw(v);
    saveStorage(notesKey, v);
  };

  // Items checked off moments ago stay visible briefly, like Reminders.
  const [lingering, setLingering] = useState<Set<string>>(new Set());
  const onCompleted = (itemId: string) => {
    setLingering((s) => new Set(s).add(itemId));
    setTimeout(() => setLingering((s) => { const n = new Set(s); n.delete(itemId); return n; }), LINGER_MS);
  };

  const [adding, setAdding] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [moveId, setMoveId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  // undefined = closed, null = whole list, string = a section
  const [historyFor, setHistoryFor] = useState<string | null | undefined>(undefined);
  const [importOpen, setImportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);

  useEffect(() => {
    if (state.loaded && !list) goBack();
  }, [state.loaded, list]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
  );

  if (!list) return null;
  const color = LIST_COLORS[list.color];
  const sections = list.sections;
  const shared = (state.members[id]?.length ?? 1) > 1;

  const visible = items.filter((i) => !i.completed || showCompleted || lingering.has(i.id));
  const completedCount = items.filter((i) => i.completed).length;
  const openCount = items.length - completedCount;

  const groups: { section: string; items: Item[] }[] = [];
  if (list.grouped) {
    // In this list's own section order, i.e. the way you walk this store.
    const by = new Map<string, Item[]>();
    for (const i of visible) {
      const sid = resolveSection(sections, i.section);
      by.set(sid, [...(by.get(sid) ?? []), i]);
    }
    for (const s of sections) {
      const its = by.get(s.id);
      if (its) groups.push({ section: s.id, items: sortItems(its, lingering) });
    }
  } else {
    groups.push({ section: "", items: visible });
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = items.map((i) => i.id);
    reorderItems(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  const openTitles = new Set(items.filter((i) => !i.completed).map((i) => i.title.toLowerCase()));
  const trip = pricesOn ? estimate(items, findProduct) : null;
  // Suggestions are always names someone typed ("Lunch meat"), never a receipt's product name ("Dietz & Watson Cantina
  // Chicken Breast"). With prices on, the ones this store's products are bought under come first, most bought first.
  const rank = new Map(catalog.map((p, n) => [p.id, n]));
  const rankOf = (t: string) => rank.get(findProduct(t)?.id ?? "") ?? Infinity;
  const suggestions = (pricesOn ? [...history].sort((a, b) => rankOf(a) - rankOf(b)) : history).filter(
    (t, n, all) => !openTitles.has(t.toLowerCase()) && all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === n,
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
      <header className="pt-safe sticky top-0 z-10 bg-background/85 px-2 pb-1 backdrop-blur-xl">
        <div className="flex h-10 items-center justify-between">
          <button className="flex items-center text-[17px]" style={{ color }} onClick={() => goBack()}>
            <ChevronLeft className="size-7" strokeWidth={2.25} /> Lists
          </button>
          <div className="flex items-center gap-1">
            <SyncBadge />
            <button
              className="flex size-9 items-center justify-center rounded-full"
              style={{ color }}
              aria-label={shared ? "People on this list" : "Share list"}
              onClick={() => setShareOpen(true)}
            >
              {shared ? <Users className="size-5.5" /> : <UserPlus className="size-5.5" />}
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-9 items-center justify-center rounded-full outline-none"
                style={{ color }}
                aria-label="List options"
              >
                <Ellipsis className="size-6" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setInfoOpen(true)}>
                  List Info <Info />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                  Share List <UserPlus />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSectionsOpen(true)}>
                  Edit Sections <ListOrdered />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => updateList(id, { grouped: !list.grouped })}>
                  {list.grouped ? "Ungroup Sections" : "Group by Section"}
                  {list.grouped ? <Rows3 /> : <LayoutList />}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setImportOpen(true)}>
                  Import Recipe <ChefHat />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate({ name: "recipes", list: id })}>
                  Recipes <BookOpen />
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setHistoryFor(null)}>
                  Recently Completed <History />
                </DropdownMenuItem>
                {pricesOn && (
                  <DropdownMenuItem onSelect={() => setReceiptOpen(true)}>
                    Receipts <Receipt />
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setShowCompleted(!showCompleted)}>
                  {showCompleted ? "Hide Completed" : "Show Completed"}
                  {showCompleted ? <EyeOff /> : <Eye />}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowNotes(!showNotes)}>
                  {showNotes ? "Hide Notes" : "Show Notes"}
                  {showNotes ? <TextSelect /> : <Text />}
                </DropdownMenuItem>
                <DropdownMenuItem destructive disabled={!completedCount} onSelect={() => clearCompleted(id)}>
                  Clear {completedCount || ""} Completed <Trash2 />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col px-4 pb-28">
        <h1 className="px-1 text-[34px] leading-tight font-bold tracking-tight" style={{ color }}>
          {list.name}
        </h1>
        {trip && trip.total > 0 && (
          <div className="px-1 pt-0.5 text-[15px]">
            <span className="font-semibold tabular-nums">≈ {money(trip.total)}</span>
            <span className="text-muted-foreground">
              {" "}for what's left{trip.missing > 0 ? ` · ${trip.missing} without a price` : ""}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between px-1 pt-0.5 pb-3 text-sm text-muted-foreground">
          <span>{openCount === 0 ? "Nothing to get" : `${openCount} to get`}</span>
          <span className="flex items-center gap-3">
            {completedCount > 0 && (
              <>
                <span>{completedCount} Completed</span>
                <button style={{ color }} onClick={() => setShowCompleted(!showCompleted)}>
                  {showCompleted ? "Hide" : "Show"}
                </button>
              </>
            )}
            <button
              className="-m-1.5 rounded-full p-1.5"
              style={{ color }}
              aria-label="Recently completed"
              onClick={() => setHistoryFor(null)}
            >
              <History className="size-4.5" />
            </button>
          </span>
        </div>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={visible.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.section || "all"}>
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <h2 className="text-[15px] font-semibold" style={{ color }}>
                      {g.section ? sectionName(sections, g.section) : g.items.length ? "Items" : ""}
                    </h2>
                    {(g.section || g.items.length > 0) && (
                      <button
                        onClick={() => setHistoryFor(g.section || null)}
                        aria-label={`Recently completed${g.section ? ` in ${sectionName(sections, g.section)}` : ""}`}
                        className="-mr-1 rounded-full p-1.5 text-muted-foreground active:bg-accent"
                      >
                        <History className="size-4" />
                      </button>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-xl bg-card shadow-sm [&>*:last-child_.item-sep]:border-b-0">
                    {g.items.map((item) => (
                      <ItemRow
                        key={item.id}
                        item={item}
                        color={color}
                        sortable={!list.grouped}
                        onCompleted={onCompleted}
                        onInfo={() => setDetailId(item.id)}
                        onMove={() => setMoveId(item.id)}
                        onEnter={() => setAdding(true)}
                        showNotes={showNotes}
                        price={pricesOn && !item.completed ? priceText(item, findProduct(item.title)) : null}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </SortableContext>
        </DndContext>

        <NewItemRow
          active={adding}
          setActive={setAdding}
          color={color}
          suggestions={suggestions}
          priceOf={pricesOn ? (t) => { const p = findProduct(t); return p ? priceLabel(p) : null; } : undefined}
          onAdd={(title) => addItem(id, title)}
          onImport={() => setImportOpen(true)}
        />

        {/* Tap empty space to add, like Reminders */}
        <div className="min-h-32 flex-1" onClick={() => setAdding(true)} />
      </main>

      <ItemDetail itemId={detailId} onClose={() => setDetailId(null)} color={color} />
      <MoveSheet itemId={moveId} onClose={() => setMoveId(null)} color={color} />
      <ListEditor open={infoOpen} onOpenChange={setInfoOpen} list={list} />
      <ShareSheet list={list} open={shareOpen} onClose={() => setShareOpen(false)} color={color} />
      <SectionsSheet list={list} open={sectionsOpen} onClose={() => setSectionsOpen(false)} color={color} />
      <RecipeImportSheet open={importOpen} onClose={() => setImportOpen(false)} listId={id} />
      {pricesOn && <ReceiptSheet listId={id} open={receiptOpen} onClose={() => setReceiptOpen(false)} color={color} />}
      <HistorySheet listId={id} section={historyFor} onClose={() => setHistoryFor(undefined)} color={color} />
    </div>
  );
}

/** "$4.29", or "$8.58" for two of them */
function priceText(item: Item, p: ReturnType<ReturnType<typeof productIndex>>) {
  const c = itemCost(item, p);
  return c == null ? null : money(c);
}

/** Done items sink to the bottom, except one checked off moments ago: it stays put until it disappears. */
function sortItems(items: Item[], lingering: Set<string>) {
  const done = (i: Item) => Number(i.completed && !lingering.has(i.id));
  return [...items].sort((a, b) => done(a) - done(b) || a.position - b.position);
}

function NewItemRow({
  active,
  setActive,
  color,
  suggestions,
  priceOf,
  onAdd,
  onImport,
}: {
  priceOf?: (title: string) => string | null;
  onImport: () => void;
  active: boolean;
  setActive: (v: boolean) => void;
  color: string;
  suggestions: string[];
  onAdd: (title: string) => void;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // On a phone, tapping a chip can blur the input before the tap lands; the blur mustn't add the half-typed text and close.
  const tappingChip = useRef(false);

  useEffect(() => {
    if (active) inputRef.current?.focus();
  }, [active]);

  const q = text.trim().toLowerCase();
  const matches = (
    q
      ? suggestions.filter((s) => s.toLowerCase().startsWith(q)).concat(
          suggestions.filter((s) => !s.toLowerCase().startsWith(q) && s.toLowerCase().includes(q)),
        )
      : suggestions
  )
    .filter((s) => s.toLowerCase() !== q)
    .slice(0, 8);

  const submit = (value = text) => {
    if (value.trim()) onAdd(value);
    setText("");
  };

  if (!active) {
    return (
      <div className="mt-3 flex items-center justify-between">
        <button
          className="flex items-center gap-3 px-3 py-2 text-[17px] font-medium"
          style={{ color }}
          onClick={() => setActive(true)}
        >
          <Plus className="size-6 rounded-full p-0.5 text-white" style={{ backgroundColor: color }} strokeWidth={3} />
          New Item
        </button>
        <button
          className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium"
          style={{ color }}
          onClick={onImport}
        >
          <ChefHat className="size-4.5" /> From Recipe
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex items-center gap-3 rounded-xl bg-card px-3 py-2.5 shadow-sm">
        <span className="size-6 shrink-0 rounded-full border-2 border-muted-foreground/40" />
        <input
          ref={inputRef}
          value={text}
          enterKeyHint="next"
          autoCapitalize="sentences"
          placeholder="Add an item"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!text.trim()) setActive(false);
              else submit();
            } else if (e.key === "Escape") {
              setText("");
              setActive(false);
            }
          }}
          onBlur={() => {
            if (tappingChip.current) return;
            submit();
            setActive(false);
          }}
          className="flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted-foreground/60"
        />
      </div>
      {matches.length > 0 && (
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {matches.map((s) => (
            <button
              key={s}
              // Keep the input focused (and the keyboard up) while tapping chips.
              onPointerDown={(e) => {
                e.preventDefault();
                tappingChip.current = true;
              }}
              // Scrolling the chips instead of tapping one: back to the input.
              onPointerCancel={() => {
                tappingChip.current = false;
                inputRef.current?.focus();
              }}
              onPointerUp={() => setTimeout(() => (tappingChip.current = false), 500)}
              onClick={() => {
                tappingChip.current = false;
                submit(s);
                inputRef.current?.focus();
              }}
              className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-sm"
            >
              <span style={{ color }}>+</span> {s}
              {priceOf?.(s) && <span className="ml-1 text-muted-foreground">{priceOf(s)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

