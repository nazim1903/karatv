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
/**
 * A phone or tablet (touch is the main way in, not a remote): true after the page starts, so the
 * first render matches the TV.
 */
export function useTouchScreen(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(pointer: coarse)");
    const on = () => setTouch(q.matches && navigator.maxTouchPoints > 0);
    on();
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return touch;
}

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
 * The main menu. While it has the remote's focus it is shown; once you pick something it
 * disappears and the page gets the whole screen. ◀ at the page's left edge (or Back) brings it back.
 * (Hidden, it stays in the page with no width, marked data-closed, so ◀ can still reach it.)
 * On a phone it always stays: there is no remote focus to bring it back, and a menu that comes
 * and goes moves the page under the finger.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  const now = useNow();
  // Debrid shows only once a debrid account is added in Settings
  const hasDebrid = useDebrid() !== null;
  const nav = useRef<HTMLElement>(null);
  const touch = useTouchScreen();
  const open = useFocusInside(nav, false) || touch;
  return (
    <nav data-column ref={nav} {...(!open ? { "data-closed": "" } : {})}
      className={cn("h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200", open ? "w-80 border-r border-border" : "w-0")}>
      <div className="no-scrollbar flex h-full w-80 flex-col gap-3 overflow-y-auto px-6 py-10">
        <div className="mb-8 px-4">
          <div className="text-3xl font-black tracking-tight">
            Kara<span className="text-primary">TV</span>
          </div>
          <div className="mt-1 text-2xl font-semibold text-muted-foreground tabular-nums">{fmtTime(now)}</div>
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
                "tv-focus flex items-center gap-5 rounded-2xl px-5 py-4 text-2xl font-semibold",
                active ? "bg-secondary text-primary" : "text-sidebar-foreground",
              )}
            >
              <span className="w-8 text-center text-3xl">{n.icon}</span>
              <span className="whitespace-nowrap">{n.label}</span>
            </Link>
          );
        })}
        <div className="mt-auto px-4 text-lg leading-snug text-muted-foreground">
          {touch ? "Tap to choose · Back to go back" : "Arrows to move · OK to select · ◀ for this menu"}
        </div>
      </div>
    </nav>
  );
}

/**
 * A page's category list (channel groups, film categories). It always stays on screen; OK on a
 * category sends the focus into the page, and ◀ at the page's left edge (or Back) returns to it
 * on the current category (data-group + data-current).
 */
export function CategoryColumn({ width = "w-96", children }: { width?: string; children: ReactNode }) {
  return (
    <div data-column className={cn("h-screen shrink-0 overflow-hidden border-r border-border", width)}>
      <div className="no-scrollbar h-full space-y-3 overflow-y-auto p-8">{children}</div>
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
