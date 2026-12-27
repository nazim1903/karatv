import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTouchScreen } from "@/components/tv";

type PhoneBridge = { phoneLink?(): string; phoneLinkClose?(): void };

/**
 * A QR code on the TV: the phone that scans it gets a small page (served by the app itself, on the
 * home Wi-Fi) to paste the playlist link. Only in the TV app; a phone or PC can paste it here.
 */
export function PhoneLinkCode({ onLink }: { onLink: (link: string) => void }) {
  const touch = useTouchScreen();
  const [address, setAddress] = useState("");
  const got = useRef(onLink);
  got.current = onLink;

  useEffect(() => {
    const w = window as unknown as { KaraTVNative?: PhoneBridge; __karatvLink?: (link: string) => void };
    const b = w.KaraTVNative;
    if (touch || !b?.phoneLink) return;
    w.__karatvLink = (link) => got.current(link);
    setAddress(b.phoneLink());
    return () => {
      delete w.__karatvLink;
      b.phoneLinkClose?.();
      setAddress("");
    };
  }, [touch]);

  const code = useMemo(() => {
    if (!address) return null;
    const qr = qrcode(0, "M");
    qr.addData(address);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  }, [address]);

  if (!code) return null;
  return (
    <div className="w-48 shrink-0 text-center">
      <svg role="img" aria-label="QR code for your phone" viewBox={`-3 -3 ${code.n + 6} ${code.n + 6}`} shapeRendering="crispEdges" className="w-full rounded-2xl bg-white">
        <path d={code.d} fill="#000" />
      </svg>
      <p className="mt-2 text-base leading-snug text-muted-foreground">Easier: scan with your phone (same Wi-Fi)</p>
    </div>
  );
}
