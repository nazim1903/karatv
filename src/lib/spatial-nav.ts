import { useEffect } from "react";

export type Dir = "up" | "down" | "left" | "right";
const SEL = "[data-nav]";
/** How much further than the nearest row ▲▼ may still land (things in one row are rarely level). */
const ROW_SLACK = 40;

/** Hidden menus (data-closed) only count when nothing else is that way: ◀ at the page's edge. */
function candidates(withClosed: boolean) {
  return Array.from(document.querySelectorAll<HTMLElement>(SEL)).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.hasAttribute("disabled") && (withClosed || !el.closest("[data-closed]"));
  });
}

/** A phone or tablet: touch is the main way in, there is no remote focus to show. */
export const isTouchScreen = () =>
  typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0;

/** `instant`: the remote's arrow is held or pressed quickly, so the page follows each step at once. */
export function focusEl(el: HTMLElement, instant = false) {
  // on a phone the page doesn't pick an item for you (it would look selected); it only scrolls to it
  if (isTouchScreen()) {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    return;
  }
  el.focus({ preventScroll: true });
  scrollToShow(el, instant);
}

/** The nearest box around el that scrolls that way (null: nothing to scroll). */
function scroller(el: HTMLElement, axis: "x" | "y"): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    const overflow = axis === "y" ? s.overflowY : s.overflowX;
    const room = axis === "y" ? p.scrollHeight > p.clientHeight : p.scrollWidth > p.clientWidth;
    if (room && (overflow === "auto" || overflow === "scroll")) return p;
  }
  return null;
}

/**
 * Smoothly brings el fully into view, like scrollIntoView({ block/inline: "nearest" }) (keeping
 * the scroll-padding margin). Worked out by hand: on the Fire Stick a smooth scrollIntoView that
 * had to go UP did nothing, so ▲ in Settings left the page stuck at the bottom; scrollBy works.
 * Held or quick presses scroll without the animation: on the Fire Stick each new smooth scroll
 * cut the last one short, so the list stalled and then jumped to the end.
 */
function scrollToShow(el: HTMLElement, instant = false) {
  const r = el.getBoundingClientRect();
  for (const axis of ["y", "x"] as const) {
    const box = scroller(el, axis);
    if (!box) continue;
    const b = box.getBoundingClientRect();
    const s = getComputedStyle(box);
    const pad = (v: string) => parseFloat(v) || 0;
    const [start, end, padStart, padEnd] =
      axis === "y"
        ? [r.top - b.top - box.clientTop, r.bottom - b.top - box.clientTop, pad(s.scrollPaddingTop), pad(s.scrollPaddingBottom)]
        : [r.left - b.left - box.clientLeft, r.right - b.left - box.clientLeft, pad(s.scrollPaddingLeft), pad(s.scrollPaddingRight)];
    const size = axis === "y" ? box.clientHeight : box.clientWidth;
    const room = size - padStart - padEnd;
    let by = 0;
    // too tall to fit: show its start; otherwise move the least that shows all of it
    if (start < padStart || end - start > room) by = start - padStart;
    else if (end > size - padEnd) by = end - (size - padEnd);
    // the first row of the page: go right to the top, so its heading shows too
    if (axis === "y" && by < 0) {
      const above = Array.from(box.querySelectorAll<HTMLElement>(SEL)).some((o) => o !== el && o.getBoundingClientRect().bottom <= r.top);
      if (!above) by = -box.scrollTop;
    }
    const behavior: ScrollBehavior = instant ? "auto" : "smooth";
    if (Math.abs(by) >= 1) box.scrollBy(axis === "y" ? { top: by, behavior } : { left: by, behavior });
  }
}

/** Whether the remote moved the focus since the page put it somewhere by itself. */
let userMoved = false;

/** Whether the focus got where it is by the remote's arrows (not put there by the page). */
export const movedByUser = () => userMoved;

export function focusFirst(root: ParentNode = document) {
  userMoved = false;
  const el = root.querySelector<HTMLElement>("[data-autofocus]") ?? root.querySelector<HTMLElement>(SEL);
  if (el) focusEl(el, true); // a page opens at its place, it doesn't slide there
}

export function moveFocus(dir: Dir, instant = false) {
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !cur.matches(SEL)) {
    focusFirst(document.querySelector("main") ?? document);
    return;
  }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  const search = (withClosed: boolean) => {
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    // ▲▼ stay in the list you're in (the menu, a category list, the page): at its end they stop;
    // only ◀▶ move between them
    const vertical = dir === "up" || dir === "down";
    const curCol = cur.closest("[data-column]");
    const found: { el: HTMLElement; primary: number; score: number }[] = [];
    for (const el of candidates(withClosed)) {
      if (el === cur) continue;
      if (vertical && el.closest("[data-column]") !== curCol) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2;
      const by = b.top + b.height / 2;
      let primary: number;
      let secondary: number;
      let overlap: boolean;
      if (dir === "left" || dir === "right") {
        if (dir === "right" ? bx <= ax + 1 || b.right <= a.right : bx >= ax - 1 || b.left >= a.left) continue;
        primary = dir === "right" ? Math.max(0, b.left - a.right) : Math.max(0, a.left - b.right);
        overlap = b.top < a.bottom && b.bottom > a.top;
        // ◀▶ stay in their row: at its end they stop (moving into another list is still fine)
        if (!overlap && el.closest("[data-column]") === curCol) continue;
        secondary = Math.abs(by - ay);
      } else {
        if (dir === "down" ? by <= ay + 1 || b.bottom <= a.bottom : by >= ay - 1 || b.top >= a.top) continue;
        primary = dir === "down" ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom);
        overlap = b.left < a.right && b.right > a.left;
        secondary = Math.abs(bx - ax);
      }
      found.push({ el, primary, score: primary + secondary * (overlap ? 0.3 : 2.5) });
    }
    // ▲▼ go to the nearest row, even when what's in it isn't straight above or below
    // (a switch at the right edge used to be skipped for a lined-up button further away)
    const nearest = Math.min(...found.map((f) => f.primary));
    for (const f of found) {
      if (vertical && f.primary > nearest + ROW_SLACK) continue;
      if (f.score < bestScore) {
        bestScore = f.score;
        best = f.el;
      }
    }
    return best as HTMLElement | null;
  };
  // hidden menus (data-closed): ◀ at the page's left edge opens the one just before; ▶ from a
  // menu opens the hidden list right after it (main menu → category list) before the page
  const closedCols = Array.from(document.querySelectorAll<HTMLElement>("[data-column][data-closed]"));
  const curCol = cur.closest("[data-column]");
  let best: HTMLElement | null = null;
  if (dir === "right" && curCol) {
    const next = closedCols.find((c) => curCol.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING && !curCol.contains(c));
    if (next) best = next.querySelector<HTMLElement>("[data-current]") ?? next.querySelector<HTMLElement>(SEL);
  }
  best ??= search(false);
  if (!best && dir === "left") {
    const before = closedCols.filter((c) => c.compareDocumentPosition(cur) & Node.DOCUMENT_POSITION_FOLLOWING);
    const col = before[before.length - 1];
    if (col) best = col.querySelector<HTMLElement>("[data-current]") ?? col.querySelector<HTMLElement>(SEL);
  }
  if (best) {
    // stepping into a menu or category list lands on its current item, not the nearest one
    const col = best.closest<HTMLElement>("[data-column]");
    if (col && !col.contains(cur)) best = col.querySelector<HTMLElement>("[data-current]") ?? best;
    focusEl(best, instant);
    userMoved = true;
  }
}

const KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/** Sent (cancelable) on the remote's Back before the default: preventDefault() to handle it on the page. */
export const BACK_EVENT = "sofatv-back";

/** Handle the remote's Back on this page; return true when handled. */
export function useBack(handler: () => boolean) {
  useEffect(() => {
    const on = (e: Event) => {
      if (handler()) e.preventDefault();
    };
    window.addEventListener(BACK_EVENT, on);
    return () => window.removeEventListener(BACK_EVENT, on);
  }, [handler]);
}

/** A press this soon after the last one counts as quick (no scroll animation). */
const QUICK_MS = 300;
/** While an arrow is held, move at most this often, so the screen keeps up with the focus. */
const HELD_STEP_MS = 90;

export function installSpatialNav(onBack: () => void) {
  let lastKey = -Infinity;
  let lastMove = -Infinity;
  const handler = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA";
    const dir = KEYS[e.key];
    if (dir) {
      if (typing && (dir === "left" || dir === "right")) return;
      e.preventDefault();
      const now = performance.now();
      const quick = e.repeat || now - lastKey < QUICK_MS;
      lastKey = now;
      if (e.repeat && now - lastMove < HELD_STEP_MS) return;
      lastMove = now;
      moveFocus(dir, quick);
      return;
    }
    if (e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack" || (e.key === "Backspace" && !typing)) {
      e.preventDefault();
      onBack();
    }
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
}

/** The info arrives after the page opens: put the remote's focus on Play once it is there. */
export function useFocusWhenLoaded(loaded: boolean) {
  useEffect(() => {
    if (!loaded) return;
    const id = requestAnimationFrame(() => {
      const cur = document.activeElement as HTMLElement | null;
      if (!userMoved || !cur || cur === document.body || !cur.matches("[data-nav]")) focusFirst(document.querySelector("main") ?? document);
    });
    return () => cancelAnimationFrame(id);
  }, [loaded]);
}
