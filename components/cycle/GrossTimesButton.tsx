"use client";

import { useState } from "react";
import { Route } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { applyGrossTimes, resetGrossTimes, saveBuffers, storedBuffers } from "@/lib/calendar/travel";
import { BufferFields } from "./BufferFields";

/** One element for the whole Durchgang: net teaching times of open visits become departure-to-return times. */
export function GrossTimesButton({ cycleId, open: openProp, onOpenChange, triggerClassName, triggerVariant = "outline" }: { cycleId: string; open?: boolean; onOpenChange?: (open: boolean) => void; triggerClassName?: string; triggerVariant?: "outline" | "link" }) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (value: boolean) => { setInnerOpen(value); onOpenChange?.(value); };
  const [busy, setBusy] = useState(false);
  const [buffers, setBuffers] = useState(storedBuffers);

  async function run() {
    setBusy(true);
    try {
      saveBuffers(buffers);
      const { done, failed } = await applyGrossTimes(cycleId, buffers);
      if (failed) toast.warning(`${failed} Besuch${failed === 1 ? "" : "e"} ohne berechenbare Route, bitte von Hand prüfen.`);
      if (done) toast.success(`Zeiten von ${done} Besuch${done === 1 ? "" : "en"} angepasst.`);
      else if (!failed) toast.info("Alle Besuche enthalten die Fahrzeit bereits.");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const n = await resetGrossTimes(cycleId, buffers);
        toast.info(n ? `${n} Besuch${n === 1 ? "" : "e"} auf Netto zurückgesetzt.` : "Keine Besuche mit berechneten Zeiten.");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={triggerVariant} className={triggerClassName} />}>
        {triggerVariant === "outline" && <Route className="size-4" aria-hidden />}{triggerVariant === "link" ? "Brutto-Zeiten berechnen" : "Brutto berechnen"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Brutto-Zeiten berechnen</DialogTitle>
          <DialogDescription>
            Ihre Besuche enthalten bisher nur die Unterrichtszeit. Abgerechnet wird aber von Abfahrt bis Rückkehr. Die Zeiten werden deshalb vorn um Anfahrt und Vorbereitung und hinten um Nachbesprechung und Rückfahrt verlängert. Die Fahrzeit holt sich die App selbst. Jeder Besuch wird nur einmal angepasst, abgerechnete bleiben unberührt. „Auf Netto zurücksetzen“ stellt die reine Unterrichtszeit wieder her.
          </DialogDescription>
        </DialogHeader>
        <BufferFields value={buffers} onChange={setBuffers} />
        <DialogFooter className="sm:flex-wrap">
          <Button variant="ghost" className="sm:mr-auto" onClick={() => void reset()}>Auf Netto zurücksetzen</Button>
          <Button variant="outline" onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button disabled={busy} onClick={() => void run()}>{busy ? "Berechne …" : "Berechnen"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
