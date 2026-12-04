import { useEffect, useState } from "react";

/**
 * Favourite channels and recently watched channels, kept on this device.
 * (Keys keep the old "sofatv-" prefix like the rest of the saved data.)
 */
const FAV = "sofatv-fav-channels";
const RECENT = "sofatv-recent-channels";
const KEEP_RECENT = 12;

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function write(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* not kept */
  }
  window.dispatchEvent(new Event(key));
}

export const favouriteIds = () => read(FAV);
export const isFavourite = (id: string) => read(FAV).includes(id);
/** Adds or removes a favourite; returns whether it is a favourite now. */
export function toggleFavourite(id: string): boolean {
  const ids = read(FAV);
  const on = !ids.includes(id);
  write(FAV, on ? [...ids, id] : ids.filter((x) => x !== id));
  return on;
}

export const recentIds = () => read(RECENT);
export function addRecent(id: string) {
  write(RECENT, [id, ...read(RECENT).filter((x) => x !== id)].slice(0, KEEP_RECENT));
}

function useIds(key: string) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const on = () => setIds(read(key));
    on();
    window.addEventListener(key, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(key, on);
      window.removeEventListener("storage", on);
    };
  }, [key]);
  return ids;
}
export const useFavourites = () => useIds(FAV);
export const useRecent = () => useIds(RECENT);

/** The name of the favourites entry in the channel groups. */
export const FAV_GROUP = "★ Favourites";
