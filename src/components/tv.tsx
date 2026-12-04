import { Link, useLocation } from "@tanstack/react-router";
import { useDebrid } from "@/lib/debrid";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Channel, Title } from "@/lib/data";
import { fmtTime } from "@/lib/data";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export function ChannelLogo({ ch, size = "md" }: { ch: Channel; size?: "sm" | "md" | "lg" | "xl" }) {
  const s = { sm: "h-14 w-14 text-xl", md: "h-20 w-20 text-2xl", lg: "h-28 w-28 text-4xl", xl: "h-40 w-40 text-6xl" }[size];
  const text = { sm: "text-base", md: "text-xl", lg: "text-3xl", xl: "text-5xl" }[size];
  const [broken, setBroken] = useState(false);
  // the provider's logo on a dark tile (most are white, made for dark screens); coloured initials if there is none
  if (ch.logo && !broken) {
    return (
      <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-secondary p-2 shadow-lg ring-1 ring-foreground/10", s)}>
        <img src={ch.logo} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" onError={() => setBroken(true)} />
      </div>
    );
  }
  return (
    <div
      className={cn("grid shrink-0 place-items-center rounded-2xl font-black tracking-tight text-foreground shadow-lg", s)}
      style={{ background: `linear-gradient(135deg, oklch(0.62 0.19 ${ch.hue}), oklch(0.38 0.15 ${ch.hue + 30}))` }}
    >
      <span className={cn(ch.short.length > 3 && text)}>{ch.short}</span>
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
  { to: "/debrid", label: "Debrid", icon: "⇩" },
  { to: "/settings", label: "Settings", icon: "⚙" },
] as const;

/** Whether the remote's focus is inside the box (follows every focus change). */
function useFocusInside(box: React.RefObject<HTMLElement | null>, initial: boolean) {
  const [inside, setInside] = useState(initial);
  useEffect(() => {
    const on = () => {
      const a = document.activeElement;
      setInside(!!a && a !== document.body && !!box.current?.contains(a));
    };
    document.addEventListener("focusin", on);
    return () => document.removeEventListener("focusin", on);
  }, [box]);
  return inside;
}

/**
 * The main menu. While it has the remote's focus it is full width; once you pick something it
 * folds into a slim strip of icons to give the page the room. ◀ (or Back) brings it out again.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  const now = useNow();
  // Debrid shows only once a debrid account is added in Settings
  const hasDebrid = useDebrid() !== null;
  const nav = useRef<HTMLElement>(null);
  const open = useFocusInside(nav, false);
  return (
    <nav data-column ref={nav}
      className={cn("flex h-screen shrink-0 flex-col gap-3 overflow-hidden border-r border-border bg-sidebar py-10 transition-[width] duration-200",
        open ? "w-80 px-6" : "w-28 px-3")}>
      <div className={cn("mb-8", open ? "px-4" : "px-1 text-center")}>
        <div className="text-3xl font-black tracking-tight">
          {open ? <>Kara<span className="text-primary">TV</span></> : <>K<span className="text-primary">.</span></>}
        </div>
        <div className={cn("mt-1 font-semibold text-muted-foreground tabular-nums", open ? "text-2xl" : "text-lg")}>{fmtTime(now)}</div>
      </div>
      {NAV.filter((n) => n.to !== "/debrid" || hasDebrid).map((n) => {
        const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
        return (
          <Link
            key={n.to}
            to={n.to}
            data-nav
            aria-label={n.label}
            {...(active ? { "data-current": "" } : {})}
            className={cn(
              "tv-focus flex items-center rounded-2xl py-4 text-2xl font-semibold",
              open ? "gap-5 px-5" : "justify-center px-0",
              active ? "bg-secondary text-primary" : "text-sidebar-foreground",
            )}
          >
            <span className="w-8 text-center text-3xl">{n.icon}</span>
            {open && <span className="whitespace-nowrap">{n.label}</span>}
          </Link>
        );
      })}
      {open && (
        <div className="mt-auto px-4 text-lg leading-snug text-muted-foreground">
          Arrows to move · OK to select · ◀ for this menu
        </div>
      )}
    </nav>
  );
}

/**
 * A page's category list (channel groups, film categories). Open while it has the focus; once you
 * move into the page it folds into a slim strip showing the category, and ◀ (or Back) opens it
 * again on the current category. The current category carries data-group + data-current.
 */
export function CategoryColumn({ label, width = "w-96", children }: { label: string; width?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const open = useFocusInside(box, true);
  // the folded strip got the focus: hand it to the current category once the list is out
  useEffect(() => {
    if (!open || document.activeElement !== document.body) return;
    const el = box.current?.querySelector<HTMLElement>("[data-group][data-current]") ?? box.current?.querySelector<HTMLElement>("[data-nav]");
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "center" });
    }
  }, [open]);
  return (
    <div ref={box} data-column
      className={cn("h-screen shrink-0 border-r border-border transition-[width] duration-200", open ? width : "w-20")}>
      {open ? (
        <div className="no-scrollbar h-full space-y-3 overflow-y-auto p-8">{children}</div>
      ) : (
        <button type="button" data-nav data-handle aria-label={`Categories: ${label}`}
          className="tv-focus-flat flex h-full w-full items-start justify-center pt-10 text-2xl font-bold text-primary">
          <span style={{ writingMode: "vertical-rl" }} className="max-h-[90vh] truncate">{label}</span>
        </button>
      )}
    </div>
  );
}

/** A real film or series poster (the provider's picture), with the name on a colour if it has none. */
export function VodPoster({ name, poster, className }: { name: string; poster: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  let hue = 0;
  for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return (
    <div
      className={cn("relative flex aspect-[2/3] flex-col justify-end overflow-hidden rounded-2xl bg-card", className)}
      style={poster && !broken ? undefined : { background: `radial-gradient(circle at 30% 20%, oklch(0.6 0.15 ${hue}), oklch(0.28 0.1 ${hue + 40}) 70%)` }}
    >
      {poster && !broken ? (
        <img src={poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="relative p-4 text-2xl font-extrabold leading-tight">{name}</span>
      )}
    </div>
  );
}
