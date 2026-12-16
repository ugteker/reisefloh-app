"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IosInstallGuide } from "@/components/IosInstallGuide";
import { isIos, isStandalone, promptInstall, useInstall } from "@/lib/pwa/install";

const noop = () => () => {};

/** Settings section: always shows how to install, per platform; the native button appears as soon as the browser allows it. */
export function InstallApp() {
  const { event, installed } = useInstall();
  const client = useSyncExternalStore(noop, () => true, () => false);
  const [guide, setGuide] = useState(false);
  if (!client) return null;
  const standalone = installed || isStandalone();
  return (
    <section className="grid gap-3 rounded-lg border p-4" aria-label="App installieren">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Download className="size-5" aria-hidden />Als App installieren</h2>
      {standalone ? (
        <p className="text-sm text-muted-foreground">Reisefloh ist als App installiert.</p>
      ) : event ? (
        <>
          <p className="text-sm text-muted-foreground">Schützt Ihre Daten vor automatischem Aufräumen, läuft auch ohne Internet und hat ein eigenes Symbol.</p>
          <Button className="justify-self-start" onClick={() => void promptInstall()}><Download className="size-4" aria-hidden />Installieren</Button>
        </>
      ) : isIos() ? (
        <>
          <p className="text-sm text-muted-foreground">Nur so bleiben Ihre Daten dauerhaft erhalten: Safari löscht Daten von Webseiten, die 7 Tage nicht geöffnet wurden. Sichern Sie sie zusätzlich unter „Daten“.</p>
          <Button className="justify-self-start" onClick={() => setGuide(true)}><Share className="size-4" aria-hidden />So geht’s</Button>
          <IosInstallGuide open={guide} onOpenChange={setGuide} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Öffnen Sie das Browsermenü (⋮) und wählen Sie „App installieren“ oder „Zum Startbildschirm hinzufügen“. Der Installieren-Button erscheint hier, sobald der Browser die Installation anbietet.</p>
      )}
    </section>
  );
}
