"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { format, parseISO } from "date-fns";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, CalendarRange, Car, List, Map as MapIcon, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CycleDashboard } from "@/components/cycle/CycleDashboard";
import { DeadlineBanner } from "@/components/cycle/DeadlineBanner";
import { InstallBanner } from "@/components/cycle/InstallBanner";
import { NextUp } from "@/components/cycle/NextUp";
import { NewCycleButton } from "@/components/cycle/NewCycleButton";
import { Coach } from "@/components/Coach";
import { StudentList } from "@/components/cycle/StudentList";
import { AllVisits } from "@/components/cycle/AllVisits";
import { PlanMenu } from "@/components/cycle/PlanMenu";
import { exportPlannedVisitsIcs } from "@/components/cycle/ExportIcsButton";
import { db } from "@/lib/db/db";
import { setActiveCycle } from "@/lib/db/cycle";
import { setHintsOn } from "@/lib/hints";

const VisitMap = dynamic(() => import("@/components/cycle/VisitMap"), { ssr: false, loading: () => <p>Lädt …</p> });

const fmt = (d: string) => format(parseISO(d), "dd.MM.yyyy");

export default function ZyklusPage() {
  const cycle = useLiveQuery(async () => (await db.cycles.filter((c) => c.active).first()) ?? null, []);
  const allCycles = useLiveQuery(async () => (await db.cycles.toArray()).sort((a, b) => b.startDate.localeCompare(a.startDate)), []);
  const visitCount = useLiveQuery(async () => (cycle ? db.visits.where("cycleId").equals(cycle.id).count() : 0), [cycle?.id]);
  const studentCount = useLiveQuery(async () => (cycle ? db.students.where("cycleId").equals(cycle.id).count() : 0), [cycle?.id]);
  const [view, setView] = useState<"people" | "visits" | "map">("people");
  const viewsRef = useRef<HTMLElement>(null);
  const visitsButtonRef = useRef<HTMLButtonElement>(null);
  const [routes, setRoutes] = useState(false);
  // no cycle yet: the first-run guide starts over, even if it was switched off before
  useEffect(() => {
    if (cycle === null) setHintsOn(true);
  }, [cycle]);
  if (cycle === undefined) return <div className="h-24 animate-pulse rounded-lg bg-muted" aria-label="Lädt" />;
  if (cycle === null)
    return (
      <div className="grid justify-items-center gap-4">
        <div className="grid justify-items-center gap-3 rounded-lg border border-dashed p-10 text-center">
          <CalendarRange className="size-8 text-muted-foreground" aria-hidden />
          <h1 className="text-lg font-medium">Noch kein Durchgang</h1>
          <p className="max-w-sm text-sm text-muted-foreground">Ein Durchgang bündelt Ihre Lehramtsanwärter(innen) und Besuche. Danach können Sie Besuche planen und die Abrechnung erstellen.</p>
          <Coach show title="Durchgang anlegen" text="Name und Zeitraum sind schon vorausgefüllt. Sie müssen nur bestätigen." side="bottom">
            <NewCycleButton label="Durchgang anlegen" primary />
          </Coach>
        </div>
      </div>
    );
  return (
    <div>
      <div className="flex flex-wrap items-stretch gap-1" role="tablist" aria-label="Durchgänge">
        {(allCycles ?? []).map((c) =>
          c.id === cycle.id ? (
            <div key={c.id} role="tab" aria-selected className="relative z-10 -mb-px flex max-w-full min-w-0 items-center gap-1 rounded-t-xl border border-b-transparent border-t-4 border-t-primary bg-card py-2.5 pr-2 pl-5">
              <h1 className="min-w-0 text-xl font-semibold [overflow-wrap:anywhere]">
                <span className="rounded-sm bg-gradient-to-b from-transparent from-60% to-yellow-300 to-60% px-1 dark:to-yellow-400/80">{c.name}</span>
              </h1>
              <NewCycleButton cycle={c} />
            </div>
          ) : (
            <button key={c.id} type="button" role="tab" aria-selected={false} className="flex min-h-11 max-w-full items-center rounded-t-lg border border-b-0 bg-muted px-3 text-left text-sm text-muted-foreground [overflow-wrap:anywhere] hover:bg-muted/60 hover:text-foreground" onClick={() => setActiveCycle(c.id)}>
              {c.name}
            </button>
          ),
        )}
        <NewCycleButton tab />
      </div>
      <div className="grid gap-6 rounded-2xl rounded-tl-none border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
        <div>
          <p className="flex flex-wrap items-center gap-x-2 text-base font-medium"><CalendarRange className="size-5 shrink-0 text-muted-foreground" aria-hidden />{fmt(cycle.startDate)} – {fmt(cycle.endDate)}</p>
        </div>
        {cycle && !!visitCount && (
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto sm:justify-end">
            <Button variant="outline" className="flex-1 border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary sm:order-last sm:flex-none" nativeButton={false} render={<Link href="/abrechnung" />}>
              Zur Abrechnung<ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {cycle && <DeadlineBanner cycleId={cycle.id} link dismissible />}
      {!!visitCount && <InstallBanner />}
      {cycle && <NextUp cycleId={cycle.id} onShowAll={() => {
        setView("visits");
        viewsRef.current?.scrollIntoView({ block: "start" });
        visitsButtonRef.current?.focus({ preventScroll: true });
      }} />}
      {cycle && !!visitCount && <CycleDashboard cycle={cycle} />}
      {cycle && (
        <section ref={viewsRef} className="grid scroll-mt-24 gap-4 border-t pt-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex w-full border-b" role="group" aria-label="Ansicht">
                {([
                  { id: "people", label: "Personen", Icon: Users },
                  { id: "visits", label: "Termine", Icon: List },
                  ...(visitCount ? [{ id: "map", label: "Karte", Icon: MapIcon }] : []),
                ] as const).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    ref={id === "visits" ? visitsButtonRef : undefined}
                    type="button"
                    aria-pressed={view === id}
                    onClick={() => setView(id as typeof view)}
                    className={`-mb-px flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors ${view === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                  >
                    <Icon className="size-4" aria-hidden />{label}
                  </button>
                ))}
              </div>
              {view === "map" && !!visitCount && (
                <Button variant={routes ? "default" : "outline"} size="sm" className={routes ? "ml-auto" : "ml-auto border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"} aria-pressed={routes} title="Fahrtwege anzeigen" onClick={() => setRoutes((r) => !r)}>
                  <Car className="size-4" aria-hidden />Fahrtwege
                </Button>
              )}
              {!!studentCount && view === "visits" && <div className="ml-auto"><PlanMenu cycle={cycle} /></div>}
            </div>
          {view === "visits" ? <AllVisits cycleId={cycle.id} onShowPeople={() => setView("people")} onExport={() => void exportPlannedVisitsIcs(cycle)} /> : view === "map" && visitCount ? <VisitMap cycle={cycle} showRoutes={routes} /> : <StudentList cycle={cycle} />}
        </section>
      )}
      </div>
    </div>
  );
}
