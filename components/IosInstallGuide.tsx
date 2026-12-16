"use client";

import { Menu, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Variant = "menu" | "bottom" | "top";

const notSafari = () => /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram/i.test(navigator.userAgent);

/** iPad: share at the top right. iPhone: iOS 26 Safari hides it behind the ≡ menu, older versions show it in the bottom bar. */
function variantOf(): Variant {
  const ua = navigator.userAgent;
  if (/ipad/i.test(ua) || (!/iphone|ipod/i.test(ua) && navigator.maxTouchPoints > 1)) return "top";
  return Number(/Version\/(\d+)/.exec(ua)?.[1]) >= 26 ? "menu" : "bottom";
}

const ARIA: Record<Variant, string> = {
  menu: "Safari-Fenster: Menü-Symbol links in der Adressleiste unten",
  bottom: "Safari-Fenster: Teilen-Symbol unten in der Mitte",
  top: "Safari-Fenster: Teilen-Symbol oben rechts",
};

function ShareMark({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="9" className="fill-primary/15 stroke-primary" strokeWidth="1" />
      <g className="stroke-primary" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-2.5 -1h-1v6h7v-6h-1" />
        <path d="M0 1.5v-8m-2.5 2.5 2.5-2.5 2.5 2.5" />
      </g>
    </g>
  );
}

function SafariSketch({ variant }: { variant: Variant }) {
  return (
    <svg viewBox="0 0 160 90" className="mx-auto h-24 text-muted-foreground" role="img" aria-label={ARIA[variant]}>
      <rect x="40" y="2" width="80" height="86" rx="10" fill="none" stroke="currentColor" strokeWidth="2" />
      {variant === "menu" && (
        <>
          <rect x="44" y="72" width="22" height="12" rx="6" fill="currentColor" opacity="0.15" />
          <rect x="69" y="72" width="34" height="12" rx="6" fill="currentColor" opacity="0.15" />
          <circle cx="112" cy="78" r="6" fill="currentColor" opacity="0.15" />
          <rect x="77" y="76" width="14" height="4" rx="2" fill="currentColor" opacity="0.35" />
          <circle cx="76" cy="78" r="5.5" className="fill-primary/15 stroke-primary" strokeWidth="1" />
          <path d="M73.5 76.5h5m-5 1.5h5m-5 1.5h3" className="stroke-primary" strokeWidth="1" strokeLinecap="round" />
        </>
      )}
      {variant === "bottom" && (
        <>
          <rect x="40" y="70" width="80" height="18" fill="currentColor" opacity="0.12" />
          <ShareMark x={80} y={79} />
        </>
      )}
      {variant === "top" && (
        <>
          <rect x="40" y="2" width="80" height="18" rx="10" fill="currentColor" opacity="0.12" />
          <ShareMark x={106} y={11} />
        </>
      )}
    </svg>
  );
}

export function IosInstallGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const variant = open ? variantOf() : "menu";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Auf dem iPhone installieren</DialogTitle>
          <DialogDescription>Ohne Installation löscht Safari Ihre Daten nach 7 Tagen ohne Nutzung.</DialogDescription>
        </DialogHeader>
        {open && notSafari() && (
          <p className="rounded-md bg-warning/10 p-2 text-sm">Öffnen Sie diese Seite zuerst in Safari. In anderen Browsern oder Apps geht es nicht.</p>
        )}
        <SafariSketch variant={variant} />
        <ol className="grid gap-3 text-sm">
          {variant === "menu" && (
            <li className="flex items-center gap-2"><Menu className="size-5 shrink-0 text-primary" aria-hidden /><span>Tippen Sie unten in der Adressleiste auf das <strong>Menü</strong>.</span></li>
          )}
          <li className="flex items-center gap-2">
            <Share className="size-5 shrink-0 text-primary" aria-hidden />
            <span>
              {variant === "menu" ? "Wählen Sie " : `Tippen Sie ${variant === "top" ? "oben rechts" : "unten"} auf `}
              <strong>Teilen</strong>, dann <strong>Zum Home-Bildschirm</strong> und <strong>Hinzufügen</strong>.
            </span>
          </li>
        </ol>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Fertig</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
