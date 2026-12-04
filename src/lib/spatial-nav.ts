import { useEffect } from "react";

export type Dir = "up" | "down" | "left" | "right";
const SEL = "[data-nav]";

function candidates() {
  return Array.from(document.querySelectorAll<HTMLElement>(SEL)).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.hasAttribute("disabled");
  });
}

export function focusEl(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}

/** Whether the remote moved the focus since the page put it somewhere by itself. */
let userMoved = false;

/** Whether the focus got where it is by the remote's arrows (not put there by the page). */
export const movedByUser = () => userMoved;

export function focusFirst(root: ParentNode = document) {
  userMoved = false;
  const el = root.querySelector<HTMLElement>("[data-autofocus]") ?? root.querySelector<HTMLElement>(SEL);
  if (el) focusEl(el);
}

export function moveFocus(dir: Dir) {
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !cur.matches(SEL)) {
    focusFirst(document.querySelector("main") ?? document);
    return;
  }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  // ▲▼ stay in the list you're in (the menu, a category list, the page): at its end they stop;
  // only ◀▶ move between them
  const vertical = dir === "up" || dir === "down";
  const curCol = cur.closest("[data-column]");
  for (const el of candidates()) {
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
      secondary = Math.abs(by - ay);
    } else {
      if (dir === "down" ? by <= ay + 1 || b.bottom <= a.bottom : by >= ay - 1 || b.top >= a.top) continue;
      primary = dir === "down" ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom);
      overlap = b.left < a.right && b.right > a.left;
      secondary = Math.abs(bx - ax);
    }
    const score = primary + secondary * (overlap ? 0.3 : 2.5);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    // stepping into a menu or category list lands on its current item, not the nearest one
    const col = best.closest<HTMLElement>("[data-column]");
    if (col && !col.contains(cur)) best = col.querySelector<HTMLElement>("[data-current]") ?? best;
    focusEl(best);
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

export function installSpatialNav(onBack: () => void) {
  const handler = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA";
    const dir = KEYS[e.key];
    if (dir) {
      if (typing && (dir === "left" || dir === "right")) return;
      e.preventDefault();
      moveFocus(dir);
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
