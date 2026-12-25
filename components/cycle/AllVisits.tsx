"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import { CalendarPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db/db";
import { isPlanned } from "@/lib/calc/calc";
import { cn } from "@/lib/utils";
import { VisitDuration } from "@/components/visits/VisitDuration";
import { GrossDuration } from "@/components/visits/GrossDuration";

export function AllVisits({ cycleId, onShowPeople, onExport }: { cycleId: string; onShowPeople: () => void; onExport?: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const data = useLiveQuery(async () => {
    const [visits, students] = await Promise.all([
      db.visits.where("cycleId").equals(cycleId).toArray(),
      db.students.where("cycleId").equals(cycleId).toArray(),
    ]);
    visits.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || "").localeCompare(b.startTime || "") || a.id.localeCompare(b.id));
    return { cycleId, visits, names: new Map(students.map((student) => [student.id, student.name])) };
  }, [cycleId]);

  if (!data || data.cycleId !== cycleId) return <p aria-live="polite">Termine werden geladen …</p>;
  if (!data.visits.length) {
    return (
      <div className="grid justify-items-start gap-2 rounded-lg border border-dashed p-4">
        <p>Noch keine Termine in diesem Durchgang.</p>
        <p className="text-sm text-muted-foreground">Legen Sie unter „Personen“ einen Besuch an oder importieren Sie Termine aus Ihrem Kalender.</p>
        <Button variant="outline" onClick={onShowPeople}>Zu Personen</Button>
      </div>
    );
  }

  const today = format(now, "yyyy-MM-dd");
  return (
    <div className="grid gap-3">
      <h2 className="text-lg font-medium">Alle Termine ({data.visits.length})</h2>
      <ul className="grid gap-2">
        {data.visits.map((visit) => {
          const isToday = visit.date === today;
          return (
            <li key={visit.id} className={cn("rounded-lg border bg-background", isToday && "border-primary/30 bg-primary/5")}>
              <Link href={`/besuche/${visit.id}`} className="flex min-h-11 flex-col gap-2 rounded-lg p-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-4">
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-medium">{format(parseISO(visit.date), "EEE, dd.MM.yyyy", { locale: de })}{visit.endDate && ` – ${format(parseISO(visit.endDate), "dd.MM.yyyy")}`}</span>
                  {visit.startTime && <span>{visit.startTime} Uhr</span>}
                  {isToday && <Badge variant="outline">Heute</Badge>}
                  {!visit.gross && <VisitDuration visit={visit} />}
                </span>
                <span className="flex min-w-0 items-center gap-3 sm:flex-1">
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{visit.studentId ? (data.names.get(visit.studentId) ?? "Besuch") : "Besuch"}</span>
                  <Badge variant="secondary">{visit.excluded ? "Nicht abgerechnet" : visit.paidAt ? "Abgerechnet" : visit.settledAt ? "Abgegeben" : visit.invoiceId ? "In Abrechnung" : isPlanned(visit) ? "Geplant" : "Durchgeführt"}</Badge>
                </span>
              </Link>
              {visit.gross && <div className="px-3 pb-2"><GrossDuration visit={visit} /></div>}
            </li>
          );
        })}
      </ul>
      {onExport && (
        <div className="flex flex-wrap items-center justify-end gap-1 text-xs text-muted-foreground">
          <span className="mr-1">Termine speichern als:</span>
          <Button size="xs" variant="ghost" aria-label="Termine als Kalenderdatei exportieren" onClick={onExport}><CalendarPlus className="size-3.5" aria-hidden />Kalender (.ics)</Button>
        </div>
      )}
    </div>
  );
}
