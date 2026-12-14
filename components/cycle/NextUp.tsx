"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import { ArrowRight, CalendarClock, ChevronDown, ChevronUp, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db/db";
import { addressKey } from "@/lib/distance/distance";
import { resolveOneWayMin } from "@/lib/distance/cache";
import { routeUrl, upcomingVisits, UPCOMING_COLLAPSED } from "@/lib/calc/upcoming";

/** Upcoming planned visits with a route link; renders nothing when none are due. */
export function NextUp({ cycleId, onShowAll }: { cycleId: string; onShowAll?: () => void }) {
  const [now, setNow] = useState(() => new Date());
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const minute = Math.floor(now.getTime() / 60_000);
  const data = useLiveQuery(async () => {
    const [visits, students] = await Promise.all([db.visits.where("cycleId").equals(cycleId).toArray(), db.students.where("cycleId").equals(cycleId).toArray()]);
    const next = upcomingVisits(visits, new Date(minute * 60_000));
    // outbound leg from the visit's own departure (previous school on multi-visit days)
    const legs = new Map<string, { km?: number; min?: number }>();
    for (const v of next.slice(0, expanded ? next.length : UPCOMING_COLLAPSED)) {
      const c = await db.routeCache.get(`${addressKey(v.departure)}>${addressKey(v.destination)}`);
      legs.set(v.id, { km: c?.oneWayKm ?? (v.distanceKm ? v.distanceKm / 2 : undefined), min: v.gross?.driveMin ?? c?.oneWayMin });
    }
    return { next, legs, names: new Map(students.map((s) => [s.id, s.name])) };
  }, [cycleId, minute, expanded]);
  const missing = data?.next.slice(0, expanded ? data.next.length : UPCOMING_COLLAPSED).filter((v) => data.legs.get(v.id)?.min === undefined && v.departure.street && v.destination.street) ?? [];
  const missingKey = missing.map((v) => v.id).join(",");
  useEffect(() => {
    // fills the cache once; the live query then re-renders with the minutes
    for (const v of missing) void resolveOneWayMin(v.departure, v.destination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);
  if (!data?.next.length) return null;
  const shown = data.next.slice(0, expanded ? data.next.length : UPCOMING_COLLAPSED);
  const hidden = Math.max(0, data.next.length - UPCOMING_COLLAPSED);
  return (
    <section aria-label="Als Nächstes">
      <Card size="sm" className="shadow-md">
        <CardContent className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-muted-foreground" aria-hidden />Als Nächstes</h2>
            {onShowAll && <Button variant="ghost" size="sm" onClick={onShowAll}>Alle Termine<ArrowRight className="size-4" aria-hidden /></Button>}
          </div>
          <ul className="grid max-h-80 divide-y overflow-y-auto">
            {shown.map((v) => {
              const d = parseISO(v.date);
              const isToday = v.date === format(now, "yyyy-MM-dd");
              const place = v.destination.label ?? v.destination.city;
              const leg = data.legs.get(v.id);
              const km = leg?.km !== undefined ? Math.round(leg.km * 10) / 10 : undefined;
              const dur = leg?.min !== undefined ? ` (${Math.round(leg.min)} min)` : "";
              return (
                <li key={v.id} className="flex items-center gap-3 py-2">
                  <Link href={`/besuche/${v.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md hover:bg-muted/50">
                    <span className={`grid min-w-12 justify-items-center rounded-md py-1 leading-tight font-semibold ${isToday ? "bg-primary/20" : "bg-primary/10"}`}>
                      {isToday ? "Heute" : format(d, "EEE", { locale: de })}
                      <small className="text-[10px] font-normal text-muted-foreground">{format(d, "dd.MM.")}</small>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{v.studentId ? (data.names.get(v.studentId) ?? "Besuch") : "Besuch"} · {v.startTime}</span>
                      <span className="block truncate text-xs text-muted-foreground">{place}{km ? ` · ${km.toLocaleString("de-DE")} km${dur}` : ""}</span>
                    </span>
                  </Link>
                  <Button variant="outline" size="sm" nativeButton={false} render={<a href={routeUrl(v.destination)} target="_blank" rel="noopener noreferrer" />}>
                    <Navigation className="size-4" aria-hidden />Route
                  </Button>
                </li>
              );
            })}
          </ul>
          {hidden > 0 && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center justify-center gap-1 rounded-md py-0.5 text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            >
              {expanded ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
              {expanded ? "Weniger" : `${hidden} weitere ${hidden === 1 ? "Termin" : "Termine"}`}
            </button>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
