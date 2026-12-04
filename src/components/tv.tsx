import { Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Channel, Title } from "@/lib/data";
import { fmtTime } from "@/lib/data";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export function ChannelLogo({ ch, size = "md" }: { ch: Channel; size?: "sm" | "md" | "lg" | "xl" }) {
  const s = { sm: "h-14 w-14 text-xl", md: "h-20 w-20 text-2xl", lg: "h-28 w-28 text-4xl", xl: "h-40 w-40 text-6xl" }[size];
  return (
    <div
      className={cn("grid shrink-0 place-items-center rounded-2xl font-black tracking-tight text-foreground shadow-lg", s)}
      style={{ background: `linear-gradient(135deg, oklch(0.62 0.19 ${ch.hue}), oklch(0.38 0.15 ${ch.hue + 30}))` }}
    >
      {ch.short}
    </div>
  );
}

export function Poster({ t, className }: { t: Title; className?: string }) {
  return (
    <div
      className={cn("relative flex aspect-[2/3] flex-col justify-end overflow-hidden rounded-2xl p-5", className)}
      style={{ background: `radial-gradient(circle at 30% 20%, oklch(0.7 0.17 ${t.hue}), oklch(0.3 0.12 ${t.hue + 40}) 70%)` }}
    >
      <div className="absolute inset-0 bg-linear-to-t from-background/90 via-transparent to-transparent" />
      <span className="relative mb-1 text-sm font-semibold uppercase tracking-widest text-foreground/80">{t.kind === "film" ? "Film" : "Series"}</span>
      <span className="relative text-2xl font-extrabold leading-tight">{t.title}</span>
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/15">
      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="mb-1 px-16 text-3xl font-bold">{title}</h2>
      <div className="no-scrollbar flex scroll-px-16 gap-8 overflow-x-auto px-16 py-8">{children}</div>
    </section>
  );
}

const NAV = [
  { to: "/", label: "Home", icon: "⌂" },
  { to: "/channels", label: "Channels", icon: "▦" },
  { to: "/guide", label: "TV Guide", icon: "☰" },
  { to: "/movies", label: "Films & Series", icon: "▶" },
  { to: "/search", label: "Search", icon: "⌕" },
  { to: "/settings", label: "Settings", icon: "⚙" },
] as const;

export function Sidebar() {
  const { pathname } = useLocation();
  const now = useNow();
  return (
    <nav className="flex h-screen w-80 shrink-0 flex-col gap-3 border-r border-border bg-sidebar px-6 py-10">
      <div className="mb-8 px-4">
        <div className="text-3xl font-black tracking-tight">
          Sofa<span className="text-primary">TV</span>
        </div>
        <div className="mt-1 text-2xl font-semibold text-muted-foreground tabular-nums">{fmtTime(now)}</div>
      </div>
      {NAV.map((n) => {
        const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
        return (
          <Link
            key={n.to}
            to={n.to}
            data-nav
            className={cn(
              "tv-focus flex items-center gap-5 rounded-2xl px-5 py-4 text-2xl font-semibold",
              active ? "bg-secondary text-primary" : "text-sidebar-foreground",
            )}
          >
            <span className="w-8 text-center text-3xl">{n.icon}</span>
            {n.label}
          </Link>
        );
      })}
      <div className="mt-auto px-4 text-lg leading-snug text-muted-foreground">
        Arrows to move · OK to select · Back to return
      </div>
    </nav>
  );
}
