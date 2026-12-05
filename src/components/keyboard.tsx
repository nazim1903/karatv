import { useEffect } from "react";
import { useTouchScreen } from "@/components/tv";

const KEYS = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ1234567890".split("");

/**
 * The on-screen keyboard for the remote, with the typed text above it. A real keyboard works
 * too (PC / Mac): letters, space and Backspace go straight into the text. On a phone it is a
 * normal text box with the phone's own keyboard instead.
 */
export function Keyboard({ value, onChange, placeholder = "Type a name…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.tagName === "INPUT" || t?.tagName === "TEXTAREA") return;
      if (e.key.length === 1 && /[\p{L}\p{N} ]/u.test(e.key)) {
        e.preventDefault();
        // as typed: Turkish capitals would turn "i" into "İ" and break searches for English titles
        onChange(value + e.key);
      } else if (e.key === "Backspace" && value) {
        // only while there's text
        e.preventDefault();
        e.stopImmediatePropagation();
        onChange(value.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [value, onChange]);

  const touch = useTouchScreen();
  if (touch) {
    return (
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="mb-6 h-20 w-full rounded-2xl border-2 border-input bg-card px-6 text-4xl font-semibold outline-none placeholder:text-muted-foreground focus:border-primary"
      />
    );
  }
  const key = "tv-focus-flat grid h-16 place-items-center rounded-xl bg-secondary text-3xl font-bold";
  return (
    <>
      <div className="mb-6 flex h-20 items-center rounded-2xl border-2 border-input bg-card px-6 text-4xl font-semibold">
        {value || <span className="text-muted-foreground">{placeholder}</span>}
        <span className="ml-1 h-10 w-1 animate-pulse bg-primary" />
      </div>
      <div className="grid grid-cols-6 gap-3">
        {KEYS.map((k, i) => (
          <button key={k} data-nav {...(i === 0 ? { "data-autofocus": "" } : {})} className={key} onClick={() => onChange(value + k)}>{k}</button>
        ))}
        <button data-nav className={`${key} col-span-3 text-2xl`} onClick={() => onChange(value + " ")}>Space</button>
        <button data-nav className={`${key} col-span-2 text-2xl`} onClick={() => onChange(value.slice(0, -1))}>⌫ Delete</button>
        <button data-nav className={`${key} text-2xl`} onClick={() => onChange("")}>Clear</button>
      </div>
    </>
  );
}
