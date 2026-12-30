import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Channel, Title } from "@/lib/data";
import { fmtTime } from "@/lib/data";
import { useNow } from "@/lib/use-now";
import { useUpdate } from "@/lib/update";
import { cn } from "@/lib/utils";
import { isTouchScreen } from "@/lib/spatial-nav";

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
      <h2 className="mb-1 px-16 text-3xl font-bold portrait:text-2xl">{title}</h2>
      <div className="no-scrollbar flex scroll-px-16 gap-8 overflow-x-auto px-16 py-8 portrait:gap-4 portrait:py-4">{children}</div>
    </section>
  );
}

// short: the name in the bottom tab bar of a phone held upright
const NAV = [
  { to: "/", label: "Home", short: "Home", icon: "⌂" },
  { to: "/channels", label: "Channels", short: "Channels", icon: "▦" },
  { to: "/guide", label: "TV Guide", short: "Guide", icon: "☰" },
  { to: "/movies", label: "Films & Series", short: "Films", icon: "▶" },
  { to: "/search", label: "Search", short: "Search", icon: "⌕" },
  { to: "/settings", label: "Settings", short: "Settings", icon: "⚙" },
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
    const on = () => setTouch(isTouchScreen());
    on();
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return touch;
}

/** A screen held upright (a phone): true after the page starts, and follows turning it. */
export function usePortrait(): boolean {
  const [upright, setUpright] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(orientation: portrait)");
    const on = () => setUpright(q.matches);
    on();
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return upright;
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
 * and goes moves the page under the finger. Held upright, it is a tab bar along the bottom.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  const now = useNow();
  const nav = useRef<HTMLElement>(null);
  const touch = useTouchScreen();
  const open = useFocusInside(nav, false) || touch;
  const hasUpdate = !!useUpdate().latest;
  return (
    <nav data-column ref={nav} {...(!open ? { "data-closed": "" } : {})}
      className={cn("relative z-20 h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200", open ? "w-80 border-r border-border" : "w-0",
        "portrait:h-auto portrait:w-full portrait:border-r-0 portrait:border-t portrait:border-border")}>
      <div className="no-scrollbar flex h-full w-80 flex-col gap-3 overflow-y-auto px-6 py-10 portrait:w-full portrait:flex-row portrait:gap-0 portrait:px-1 portrait:py-1">
        <div className="mb-8 px-4 portrait:hidden">
          <div className="text-3xl font-black tracking-tight">
            Kara<span className="text-primary">TV</span>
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
              aria-label={n.label}
              {...(active ? { "data-current": "" } : {})}
              className={cn(
                "tv-focus flex items-center gap-5 rounded-2xl px-5 py-4 text-2xl font-semibold",
                "portrait:min-w-0 portrait:flex-1 portrait:flex-col portrait:gap-0.5 portrait:px-1 portrait:py-1.5 portrait:text-base",
                active ? "bg-secondary text-primary" : "text-sidebar-foreground",
              )}
            >
              <span className="relative w-8 text-center text-3xl portrait:text-2xl">
                {n.icon}
                {/* a new version is waiting in Settings */}
                {hasUpdate && n.to === "/settings" && <span className="absolute -right-1 top-0 h-3 w-3 rounded-full bg-primary" />}
              </span>
              <span className="whitespace-nowrap portrait:hidden">{n.label}</span>
              <span className="hidden whitespace-nowrap portrait:inline">{n.short}</span>
            </Link>
          );
        })}
        <div className="mt-auto px-4 text-lg leading-snug text-muted-foreground portrait:hidden">
          {touch ? "Tap to choose · Back to go back" : "Arrows to move · OK to select · ◀ for this menu"}
        </div>
      </div>
    </nav>
  );
}

/**
 * A page's category list (channel groups, film categories). It always stays on screen; OK on a
 * category sends the focus into the page, and ◀ at the page's left edge (or Back) returns to it
 * on the current category (data-group + data-current). On a phone held upright it is a strip
 * of buttons across the top that scrolls sideways (its heading is left out: the page has one).
 */
export function CategoryColumn({ width = "w-96", children }: { width?: string; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  // upright phone: bring the chosen category into view in the strip
  useEffect(() => {
    const box = strip.current;
    const on = box?.querySelector<HTMLElement>("[data-current]");
    if (!box || !on || !window.matchMedia("(orientation: portrait)").matches) return;
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  });
  return (
    <div data-column className={cn("h-screen shrink-0 overflow-hidden border-r border-border", width,
      "portrait:h-auto portrait:w-full portrait:border-r-0 portrait:border-b")}>
      <div ref={strip} className={cn("no-scrollbar h-full space-y-3 overflow-y-auto p-8",
        "portrait:flex portrait:h-auto portrait:items-center portrait:gap-2 portrait:space-y-0 portrait:overflow-x-auto portrait:overflow-y-hidden portrait:px-4 portrait:py-3",
        "portrait:[&>h1]:hidden portrait:[&>*]:mb-0 portrait:[&>*]:w-auto portrait:[&>*]:shrink-0 portrait:[&>*]:whitespace-nowrap portrait:[&>button]:px-5 portrait:[&>button]:py-2.5")}>
        {children}
      </div>
    </div>
  );
}

/** The provider links to big TMDB posters (600 × 900); a smaller one fills the same place and saves the TV's memory. */
export const smallPoster = (url: string) => url.replace(/^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w5\d\d|w6\d\d|w7\d\d|w1\d{3})[^/]*\//, "$1w342/");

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
        <img src={smallPoster(poster)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="relative p-4 text-2xl font-extrabold leading-tight">{name}</span>
      )}
    </div>
  );
}
