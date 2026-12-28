import { useEffect, useState } from "react";
import { Check, Copy, MonitorSmartphone, Plus, X } from "lucide-react";
import type { NewScreen, Screen } from "../../shared/types";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addScreen, getScreens, removeScreen } from "@/lib/screens";
import { timeAgo } from "@/lib/utils";

/** Smart displays that show this person's recipes and lists: add one, see that it's alive, remove it. */
export function ScreensSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [screens, setScreens] = useState<Screen[] | null>(null);
  const [name, setName] = useState("");
  const [added, setAdded] = useState<NewScreen | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setAdded(null);
    setConfirm(null);
    setError(null);
    getScreens().then(setScreens).catch((e: Error) => setError(e.message));
  }, [open]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const add = () =>
    run(async () => {
      const s = await addScreen(name.trim() || "Kitchen");
      setAdded(s);
      setScreens((all) => [...(all ?? []), s.screen]);
      setName("");
    });

  const remove = (id: string) =>
    run(async () => {
      await removeScreen(id);
      setScreens((all) => all?.filter((s) => s.id !== id) ?? null);
      if (added?.screen.id === id) setAdded(null);
    });

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title="Kitchen Screens" hideCancel>
      <div className="space-y-4 pb-4">
        <p className="px-1 text-sm text-muted-foreground">
          A smart display running TECHO5 can show your lists and step through a recipe, using its <b>Mealie</b> add-on. It sees what you
          see, and can check items off as you, but can't change anything else.
        </p>

        {!!screens?.length && (
          <ul className="divide-y overflow-hidden rounded-xl bg-card shadow-sm">
            {screens.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <MonitorSmartphone className="text-primary size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="text-xs text-muted-foreground">{s.lastSeen ? `Last seen ${timeAgo(s.lastSeen)}` : "Not connected yet"}</div>
                </div>
                {confirm === s.id ? (
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(s.id)}>Remove</Button>
                ) : (
                  <button
                    aria-label={`Remove ${s.name}`}
                    className="rounded-full p-1.5 text-muted-foreground active:bg-accent"
                    onClick={() => setConfirm(s.id)}
                  >
                    <X className="size-4.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {added ? (
          <section className="space-y-3 rounded-xl bg-card p-4 shadow-sm">
            <h3 className="font-medium">Connect “{added.screen.name}”</h3>
            <p className="text-sm text-muted-foreground">
              On the display's setup page, go to <b>System → Add-ons</b>, install <b>Mealie</b>, and open its settings. Paste these in, then
              press <b>Test</b>.
            </p>
            <CopyField label="Mealie address" value={added.address} />
            <CopyField label="API token" value={added.token} />
            <p className="text-xs text-muted-foreground">
              The token is only shown now. If you lose it, remove this screen and add it again.
            </p>
          </section>
        ) : (
          <section className="space-y-2 rounded-xl bg-card p-4 shadow-sm">
            <h3 className="font-medium">Add a screen</h3>
            <div className="flex gap-2">
              <Input className="flex-1" placeholder="Kitchen" aria-label="Screen name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              <Button disabled={busy} onClick={add}><Plus /> Add</Button>
            </div>
          </section>
        )}
        {error && <p className="px-1 text-sm text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* No clipboard over plain http: the field selects itself on focus, so it can be copied by hand. */
    }
  };
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="flex gap-2">
        <input
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 font-mono text-sm outline-none"
        />
        <Button size="sm" variant="secondary" className="h-auto" onClick={copy} aria-label={`Copy ${label}`}>
          {copied ? <Check /> : <Copy />}
        </Button>
      </span>
    </label>
  );
}
