import { Clock } from "lucide-react";
import { rowCalc } from "@/lib/calc/calc";
import type { Visit } from "@/lib/db/types";

export function VisitDuration({ visit, compact = false }: { visit: Visit; compact?: boolean }) {
  const validTime = (time: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
  const minutes = validTime(visit.startTime) && validTime(visit.endTime) && (!visit.endDate || visit.endDate >= visit.date)
    ? rowCalc(visit).durationMin
    : NaN;
  const label = Number.isFinite(minutes) && minutes > 0
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} h`
    : "unbekannt";

  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />{compact ? <><span className="sr-only">Dauer: </span>{label}</> : `Dauer: ${label}`}</span>;
}
