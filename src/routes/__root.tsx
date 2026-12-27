import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { installPolyfills } from "@/lib/polyfills";
import { exitApp, installNativeResults, isNativeApp } from "@/lib/native";
import { startGuide } from "@/lib/guide";
import { installUpdates } from "@/lib/update";
import { installSync } from "@/lib/history";
import { savedAccount } from "@/lib/xtream";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { Sidebar } from "../components/tv";
import { installSpatialNav, focusFirst, focusEl, BACK_EVENT, isTouchScreen } from "../lib/spatial-nav";

/** The pages in the menu: Back there only moves up to the menu, it never leaves them. */
const MENU_PAGES = ["/", "/channels", "/guide", "/movies", "/search", "/settings"];

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

// older TV web engines; and the Fire Stick app handing finished films back to the watch history
installPolyfills();
installNativeResults();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "KaraTV" },
      { name: "description", content: "Live TV, guide, films and series — made for the remote." },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "KaraTV" },
      { property: "og:description", content: "Live TV, guide, films and series — made for the remote." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&display=swap" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const { pathname } = useLocation();
  const fullscreen = pathname.startsWith("/watch") || pathname.startsWith("/play");
  const [exitAsk, setExitAskState] = useState<null | "hint" | "ask">(null);
  const lastBack = useRef(0);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setExitAsk = useCallback((a: null | "hint" | "ask") => {
    setExitAskState(a);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    if (a === "hint") hintTimer.current = setTimeout(() => setExitAskState((x) => (x === "hint" ? null : x)), 1500);
  }, []);

  useEffect(
    () =>
      // The remote's Back / Esc, one step at a time and never further than the menu:
      // - a page may handle it itself first (the channel player goes to its category);
      // - in a player or a page opened from a list (a film, a series, sources…): back to where you were;
      // - on a menu page: from the content to its category list, then to the menu, then nothing.
      installSpatialNav(() => {
        const ev = new Event(BACK_EVENT, { cancelable: true });
        window.dispatchEvent(ev);
        if (ev.defaultPrevented) return;
        const path = window.location.pathname.replace(/\/$/, "") || "/";
        if (!MENU_PAGES.includes(path)) {
          if (window.history.length > 1) router.history.back();
          else void router.navigate({ to: path.startsWith("/play") || path.startsWith("/movies") ? "/movies" : path.startsWith("/watch") ? "/channels" : "/" });
          return;
        }
        const at = document.activeElement as HTMLElement | null;
        // a phone: Back from a menu page goes Home, and on Home asks to leave (as Android apps do)
        const phone = isTouchScreen();
        if (phone && path !== "/") {
          void router.navigate({ to: "/" });
          return;
        }
        if (at?.closest("nav") || phone) {
          // in the main menu: Back twice quickly asks whether to leave the app
          if (!isNativeApp()) return;
          const now = Date.now();
          if (now - lastBack.current < 1500) {
            lastBack.current = 0;
            setExitAsk("ask");
          } else {
            lastBack.current = now;
            setExitAsk("hint");
          }
          return;
        }
        const group = document.querySelector<HTMLElement>("main [data-group][data-current]");
        if (group && at && at !== group && at.dataset["group"] === undefined && at.closest("main") && !at.closest("[data-column]")) {
          focusEl(group);
          return;
        }
        const menu = document.querySelector<HTMLElement>(`nav a[href="${path}"]`) ?? document.querySelector<HTMLElement>("nav [data-nav]");
        if (menu) focusEl(menu);
      }),
    [router, setExitAsk],
  );

  // each page puts the focus on its first item; but when the app opens on Home, the main menu
  // has it (on Home), not the channels
  // a phone: a tapped button keeps no remote highlight (text boxes keep the focus for typing)
  useEffect(() => {
    const tapped = () => {
      const a = document.activeElement;
      if (isTouchScreen() && a instanceof HTMLElement && !a.matches("input, textarea, select")) a.blur();
    };
    document.addEventListener("click", tapped);
    return () => document.removeEventListener("click", tapped);
  }, []);

  const opened = useRef(false);
  useEffect(() => {
    if (savedAccount()) startGuide();
    // the watch history shared with the other devices (when a home server is set)
    installSync();
    installUpdates();
  }, []);
  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    const id = requestAnimationFrame(() => {
      const menu = first && pathname === "/" ? document.querySelector<HTMLElement>("nav [data-current]") : null;
      if (menu) focusEl(menu);
      else focusFirst(document.querySelector("main") ?? document);
    });
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      {fullscreen ? (
        <Outlet />
      ) : (
        <div className="flex h-screen w-screen portrait:flex-col-reverse">
          <Sidebar />
          <main className="h-screen min-w-0 flex-1 scroll-py-24 overflow-y-auto no-scrollbar portrait:h-auto portrait:min-h-0">
            <Outlet />
          </main>
        </div>
      )}
      {exitAsk === "hint" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-12 z-50 flex justify-center">
          <div className="rounded-2xl bg-background/95 px-10 py-5 text-3xl font-bold shadow-2xl">Press Back again to exit</div>
        </div>
      )}
      {exitAsk === "ask" && <ExitDialog onStay={() => setExitAsk(null)} />}
    </QueryClientProvider>
  );
}

/** "Exit KaraTV?" — Stay has the focus; ◀▶ choose, OK confirms, Back stays. */
function ExitDialog({ onStay }: { onStay: () => void }) {
  const before = useRef<HTMLElement | null>(null);
  const [exit, setExit] = useState(false);
  useEffect(() => {
    before.current = document.activeElement as HTMLElement | null;
    const stay = () => {
      onStay();
      before.current?.focus({ preventScroll: true });
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") setExit((x) => !x);
      else if (e.key === "Enter") {
        const leave = document.querySelector("[data-exit-choice][data-on]")?.getAttribute("data-exit-choice") === "exit";
        if (leave) exitApp();
        else stay();
      } else if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack" || e.key === "BrowserBack") stay();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onStay]);
  const btn = (on: boolean) => `rounded-2xl px-12 py-5 text-3xl font-bold ${on ? "bg-primary text-primary-foreground shadow-[var(--focus-glow)]" : "bg-secondary"}`;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70">
      <div className="rounded-3xl bg-card px-16 py-12 text-center shadow-2xl">
        <div className="text-5xl font-black">Exit KaraTV?</div>
        <div className="mt-10 flex justify-center gap-6">
          <button type="button" data-exit-choice="stay" {...(!exit ? { "data-on": "" } : {})} className={btn(!exit)} onClick={onStay}>Stay</button>
          <button type="button" data-exit-choice="exit" {...(exit ? { "data-on": "" } : {})} className={btn(exit)} onClick={() => exitApp()}>Exit</button>
        </div>
      </div>
    </div>
  );
}
