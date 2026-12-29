"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { enterLicenceKey } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TRIAL_DAYS, licenceDate, searchRefusal, type LicenceState } from "@/lib/licence-meta";
import { cn } from "@/lib/utils";

declare global {
  /** set by /region.js when a page loads, and here when a key is entered */
  var __LOCALLEAD_LICENCE__: LicenceState | undefined;
}

const OFF: LicenceState = { kind: "off" };
const CHANGED = "locallead:licence";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/** The server renders "off", because the state is only known when the page loads. */
export function useLicence(): LicenceState {
  return useSyncExternalStore(subscribe, () => globalThis.__LOCALLEAD_LICENCE__ ?? OFF, () => OFF);
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** In the top bar during and after the trial. Nothing with a licence. */
export function LicencePill() {
  const s = useLicence();
  if (s.kind === "off" || s.kind === "licensed") return null;
  const trial = s.kind === "trial";
  return (
    <Link
      href="/data"
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap tabular-nums transition-colors",
        trial && s.daysLeft > 3
          ? "border-border text-muted-foreground hover:text-foreground"
          : "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200",
      )}
    >
      {trial ? `Trial: ${days(s.daysLeft)} left` : s.kind === "trial-ended" ? "Trial ended" : "Updates ended"}
    </Link>
  );
}

/** On the Data page: what this copy may do, and where to enter a key. Only when the build uses keys. */
export function LicenceCard() {
  const s = useLicence();
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [replacing, setReplacing] = useState(false);
  if (s.kind === "off") return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await enterLicenceKey(text).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      setError(r ? r.error : "Couldn't check the key. Try again.");
      return;
    }
    globalThis.__LOCALLEAD_LICENCE__ = r.value;
    window.dispatchEvent(new Event(CHANGED));
    setText("");
    setReplacing(false);
    toast.success("Licence key saved. Thank you!");
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-border" aria-label="Licence">
      <header className="border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <KeyRound className="size-4 text-muted-foreground" /> Licence
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {s.kind === "licensed"
            ? `Licence ${s.number}. Works forever with every version released until ${licenceDate(s.updatesUntil)}.`
            : s.kind === "trial"
              ? `${days(s.daysLeft)} left of your ${TRIAL_DAYS}-day trial, with everything included. After that only finding new leads stops: your leads, calls, do-not-call list and backups keep working.`
              : searchRefusal(s)}
        </p>
      </header>
      {s.kind === "licensed" && !replacing ? (
        <div className="px-4 py-3">
          <Button variant="outline" onClick={() => setReplacing(true)}>
            Enter another key
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-2 px-4 py-3">
          <label htmlFor="licence-key" className="text-xs font-medium text-muted-foreground">
            Licence key
          </label>
          <Textarea
            id="licence-key"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="LL1.…"
            rows={3}
            maxLength={5000}
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-xs break-all"
            aria-invalid={error !== null}
            aria-describedby={error ? "licence-error" : undefined}
          />
          {error && (
            <p id="licence-error" role="alert" className="text-xs text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || text.trim() === ""}>
            {busy && <Loader2 className="animate-spin" />} Save key
          </Button>
          <p className="text-[11px] text-muted-foreground">Checked on this computer. Nothing is sent anywhere.</p>
        </form>
      )}
    </section>
  );
}
