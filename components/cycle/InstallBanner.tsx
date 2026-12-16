"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, X } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IosInstallGuide } from "@/components/IosInstallGuide";
import { isIos, isStandalone, promptInstall, useInstall } from "@/lib/pwa/install";

const KEY = "rka-install-banner";
const SNOOZE_MS = 7 * 24 * 3600 * 1000;

const noop = () => () => {};

const hidden = () => {
  const v = localStorage.getItem(KEY);
  return v === "never" || (!!v && Number(v) > Date.now());
};

/** Install offer on the cycle page, once there is data worth protecting. Later reminder: 7 days; ✕: never again (settings stay as fallback). */
export function InstallBanner() {
  const { event, installed } = useInstall();
  const client = useSyncExternalStore(noop, () => true, () => false);
  const [, rerender] = useState(0);
  const [guide, setGuide] = useState(false);
  if (!client || installed || isStandalone() || hidden()) return null;
  const ios = isIos();
  if (!event && !ios) return null;
  const hide = (value: string) => { localStorage.setItem(KEY, value); rerender((n) => n + 1); };
  return (
    <Alert className="border-primary/40 bg-primary/5">
      <Download aria-hidden />
      <AlertTitle>Daten sicher aufbewahren</AlertTitle>
      <AlertDescription className="grid gap-2">
        Als App installiert bleiben Ihre Daten dauerhaft erhalten und die App läuft auch offline.
        <div className="flex flex-wrap items-center gap-2">
          {event ? <Button size="sm" onClick={() => void promptInstall()}>Installieren</Button> : <Button size="sm" onClick={() => setGuide(true)}>So geht’s</Button>}
          <Button size="sm" variant="ghost" onClick={() => hide(String(Date.now() + SNOOZE_MS))}>Später</Button>
        </div>
      </AlertDescription>
      <AlertAction>
        <Button variant="ghost" size="icon-sm" aria-label="Nicht mehr anzeigen" onClick={() => hide("never")}><X className="size-4" aria-hidden /></Button>
      </AlertAction>
      <IosInstallGuide open={guide} onOpenChange={setGuide} />
    </Alert>
  );
}
