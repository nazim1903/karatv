import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One block of the Settings page: a small coloured icon, a title, a line of explanation. */
export function SettingsCard({ icon, tone = "amber", title, hint, status, children, className }: {
  icon: ReactNode;
  /** A status pill shown at the right of the title. */
  status?: ReactNode;
  tone?: "amber" | "sky" | "violet" | "emerald";
  title: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    amber: "bg-amber-400/15 text-amber-300",
    sky: "bg-sky-400/15 text-sky-300",
    violet: "bg-violet-400/15 text-violet-300",
    emerald: "bg-emerald-400/15 text-emerald-300",
  };
  return (
    <section className={cn("flex flex-col rounded-3xl border border-white/5 bg-card/70 p-7 shadow-xl shadow-black/20 portrait:p-5", className)}>
      <div className="flex items-center gap-4">
        <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl [&>svg]:h-6 [&>svg]:w-6", tones[tone])}>{icon}</span>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold leading-tight">{title}</h2>
          {hint && <p className="mt-0.5 text-base leading-snug text-muted-foreground">{hint}</p>}
        </div>
        {status && <div className="ml-auto shrink-0 self-start">{status}</div>}
      </div>
      <div className="mt-5 flex flex-1 flex-col">{children}</div>
    </section>
  );
}

/** "● Active" — a small status pill. */
export function StatusPill({ tone, children }: { tone: "ok" | "busy" | "bad" | "off"; children: ReactNode }) {
  const tones = {
    ok: "bg-emerald-400/15 text-emerald-300",
    busy: "bg-sky-400/15 text-sky-300",
    bad: "bg-red-400/15 text-red-300",
    off: "bg-white/5 text-muted-foreground",
  };
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full px-3 py-1 text-base font-semibold", tones[tone])}>
      <span className="h-2 w-2 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** A label and its value, on one line. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-white/5 py-2.5 text-lg last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-semibold">{children}</span>
    </div>
  );
}

export const settingsButton = "tv-focus rounded-xl px-6 py-3 text-lg font-bold";
export const settingsInput =
  "tv-focus-flat h-14 w-full rounded-xl border border-white/10 bg-background/60 px-5 text-xl focus:bg-background focus:text-foreground";
