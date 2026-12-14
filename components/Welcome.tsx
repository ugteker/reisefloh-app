"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileJson, History, Lock, Smartphone } from "lucide-react";
import { importAll } from "@/lib/backup/backup";
import { getProfile } from "@/lib/db/profile";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Logo } from "@/components/Logo";
import { ReceiveDialog } from "@/components/SyncDialogs";
import { cn } from "@/lib/utils";

export function Welcome() {
  const router = useRouter();
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function afterImport() {
    const next = await getProfile();
    router.replace(next.setupComplete ? "/zyklus" : "/einrichtung");
  }

  async function restore(f: File) {
    try {
      await importAll(await f.text());
      toast.success("Sicherung wiederhergestellt.");
      await afterImport();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Wiederherstellen fehlgeschlagen.");
    }
  }

  return (
    <div data-welcome className="grid justify-items-center gap-4 bg-gradient-to-b from-primary/10 via-primary/5 to-transparent px-4 pt-6 pb-4 text-center sm:pt-10">
      <Logo plain className="h-10 w-auto text-primary" />
      <h1 className="grid max-w-full gap-3 text-[clamp(2rem,10vw,3rem)] font-extrabold leading-none tracking-tight sm:text-7xl">
        <span className="animate-in fade-in slide-in-from-bottom-3 duration-500 motion-reduce:animate-none">Reisefloh</span>
        <span className="justify-self-center rounded-sm bg-gradient-to-b from-transparent from-60% to-yellow-300 to-60% px-2 text-foreground animate-in fade-in slide-in-from-bottom-3 duration-500 [animation-delay:150ms] fill-mode-backwards motion-reduce:animate-none dark:to-yellow-400/80">rechnet ab</span>
        <span className="mt-2 text-lg font-semibold tracking-[0.14em] text-primary uppercase animate-in fade-in duration-500 [animation-delay:350ms] fill-mode-backwards motion-reduce:animate-none sm:text-2xl">für Fachleiter</span>
      </h1>
      <Link href="/einrichtung" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto sm:px-10")}>Los geht’s</Link>
      <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
      <button type="button" className="-mt-1 flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-2 text-muted-foreground hover:text-foreground" onClick={() => setRestoreOpen(true)}><History className="size-4" aria-hidden />Bereits Daten? Wiederherstellen</button>
      <Dialog open={restoreOpen} onOpenChange={setRestoreOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Daten wiederherstellen</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Button variant="outline" onClick={() => { setRestoreOpen(false); file.current?.click(); }}><FileJson aria-hidden />Aus Sicherungsdatei</Button>
            <Button variant="outline" onClick={() => { setRestoreOpen(false); setReceiveOpen(true); }}><Smartphone aria-hidden />Von anderem Gerät (WLAN)</Button>
          </div>
        </DialogContent>
      </Dialog>
      <ReceiveDialog open={receiveOpen} onOpenChange={setReceiveOpen} onImported={afterImport} />
      <p className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted-foreground">
        <Lock className="size-4 shrink-0" aria-hidden />
        <span>Ihre Daten bleiben nur auf Ihrem Gerät.</span>
        <button type="button" className="min-h-11 underline underline-offset-2 hover:text-foreground" onClick={() => setPrivacyOpen(true)}>Mehr erfahren</button>
      </p>
      <Dialog open={privacyOpen} onOpenChange={setPrivacyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Datenschutz</DialogTitle>
          </DialogHeader>
          <ul className="list-disc space-y-2 pl-6 text-sm text-muted-foreground">
            <li>Kein Konto, keine Anmeldung, keine Speicherung auf einem Server.</li>
            <li>Name, Bankverbindung, Lehramtsanwärter(innen) und Besuche liegen nur in diesem Browser.</li>
            <li>Für die Entfernungsberechnung werden lediglich Adressen an einen Routendienst gesendet, keine Namen.</li>
            <li>Unter Einstellungen → Daten können Sie jederzeit eine Sicherung herunterladen oder alles löschen.</li>
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
