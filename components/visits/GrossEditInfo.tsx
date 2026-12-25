import { Button } from "@/components/ui/button";
import { grossText } from "@/lib/calendar/travel";
import type { Visit } from "@/lib/db/types";

export function GrossEditInfo({ visit, remove, onRemoveChange }: { visit: Visit; remove: boolean; onRemoveChange: (remove: boolean) => void }) {
  if (!visit.gross) return null;
  return (
    <div className="grid gap-1 rounded-lg border bg-muted/20 p-3 text-sm">
      <p className="font-medium">Berechnete Brutto-Zeit {visit.startTime}–{visit.endTime} Uhr</p>
      <p className="text-xs text-muted-foreground">{grossText(visit.gross)}</p>
      <p className="text-xs text-muted-foreground">{remove ? "Beim Speichern wird die Brutto-Berechnung entfernt." : "Bei Änderungen der Unterrichtszeit oder Strecke wird sie beim Speichern neu berechnet."}</p>
      <Button type="button" variant="link" className="w-fit px-0" onClick={() => onRemoveChange(!remove)}>{remove ? "Entfernen rückgängig machen" : "Brutto-Berechnung entfernen"}</Button>
    </div>
  );
}
