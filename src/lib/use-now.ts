import { useEffect, useState } from "react";

const BLOCK = 30 * 60_000;
// Starts on a 30-minute block so server and browser render the same; live time after mount.
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / BLOCK) * BLOCK + 10 * 60_000);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
