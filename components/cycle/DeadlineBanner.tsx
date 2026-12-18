"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { format, parseISO } from "date-fns";
import { X } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db/db";
import { daysLeft, deadlineOf, deadlineState, dueVisits } from "@/lib/calc/deadline";
import { isPlanned } from "@/lib/calc/calc";
import type { Visit } from "@/lib/db/types";

const DISMISS_KEY = "deadline-banner-dismissed";

const fmt = (d: string) => format(parseISO(d), "dd.MM.yyyy");

/** Warns about open visits whose 6-month claim deadline has passed or ends within 30 days. With `dismissible` it can be hidden until the situation changes (more or other due visits). */
export function DeadlineBanner({ cycleId, link, dismissible }: { cycleId: string; link?: boolean; dismissible?: boolean }) {
  const due = useLiveQuery(async () => dueVisits(await db.visits.where("cycleId").equals(cycleId).toArray()), [cycleId]);
  const [, rerender] = useState(0);
  if (!due?.length) return null; // also keeps server and first client render free of localStorage reads
  const overdue = due.filter((v) => deadlineState(v) === "overdue").length;
  const soon = due.length - overdue;
  const oldest = due[0];
  const signature = `${overdue}|${soon}|${oldest.date}`;
  if (dismissible && localStorage.getItem(`${DISMISS_KEY}:${cycleId}`) === signature) return null;
  return (
    <Alert variant={overdue ? "destructive" : "default"} className={overdue ? undefined : "border-warning/40 bg-warning/10"}>
      <AlertTitle className={dismissible ? "pr-10" : undefined}>
        {[overdue && `${overdue} ${overdue === 1 ? "Besuch" : "Besuche"} nach Fristablauf`, soon && `${soon} ${soon === 1 ? "Besuch" : "Besuche"} bald fällig`].filter(Boolean).join(" · ")}
      </AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-2">
        Abrechnung ist innerhalb von 6 Monaten nach dem Besuch einzureichen. Ältester offener Besuch: {fmt(oldest.date)} (Frist {fmt(deadlineOf(oldest.date))}).
        {link && <Button size="sm" nativeButton={false} render={<Link href="/abrechnung" />}>Zur Abrechnung</Button>}
      </AlertDescription>
      {dismissible && (
        <AlertAction>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Hinweis ausblenden"
            onClick={() => { localStorage.setItem(`${DISMISS_KEY}:${cycleId}`, signature); rerender((n) => n + 1); }}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}

/** Per-visit status: settled, overdue, or due within 30 days. Nothing for visits with time left or planned ones. */
export function DeadlineBadge({ visit }: { visit: Visit }) {
  if (isPlanned(visit)) return null;
  const state = deadlineState(visit);
  if (state === "excluded") return <Badge variant="outline" className="text-muted-foreground">nicht abgerechnet</Badge>;
  if (state === "paid") return <Badge variant="outline" className="border-success/40 bg-success/10 text-success">abgerechnet {fmt(visit.paidAt!)}</Badge>;
  if (state === "settled") return <Badge variant="outline" className="border-success/40 bg-success/10 text-success">abgerechnet {fmt(visit.settledAt!)}</Badge>;
  if (state === "overdue") return <Badge variant="destructive">Frist abgelaufen</Badge>;
  if (state === "soon") return <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning">noch {daysLeft(visit.date)} Tage</Badge>;
  return null;
}
