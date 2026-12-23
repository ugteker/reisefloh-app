"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarClock, Check, Hourglass, Minus, Plus, TrendingUp, TriangleAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { updateCycle } from "@/lib/db/cycle";
import { money } from "@/lib/format";
import type { CourseCycle } from "@/lib/db/types";
import { useCycleForecast } from "./useCycleForecast";

/** The default number of visits per LAA, editable in place. */
function TargetEditor({ cycle, target }: { cycle: CourseCycle; target: number }) {
  const set = (n: number) => updateCycle(cycle.id, { visitsPerStudent: Math.min(50, Math.max(1, n)) });
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="rounded px-1 font-semibold text-primary underline decoration-dotted underline-offset-2 hover:bg-primary/10" aria-label={`Standard ${target} Besuche pro LAA, ändern`} />}>
        {target}
      </PopoverTrigger>
      <PopoverContent className="grid w-52 gap-2">
        <span className="text-sm">Besuche pro LAA</span>
        <div className="flex items-center justify-between gap-2">
          <Button size="icon" variant="outline" aria-label="Weniger" disabled={target <= 1} onClick={() => set(target - 1)}><Minus className="size-4" aria-hidden /></Button>
          <span className="text-xl font-semibold tabular-nums">{target}</span>
          <Button size="icon" variant="outline" aria-label="Mehr" disabled={target >= 50} onClick={() => set(target + 1)}><Plus className="size-4" aria-hidden /></Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Tile({ label, Icon, value, hint, accent }: { label: string; Icon: LucideIcon; value: string; hint?: React.ReactNode; accent?: boolean }) {
  return (
    <Card size="sm" className="shadow-md">
      <CardContent className="grid gap-0.5">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" aria-hidden />{label}</span>
        <span className={`text-xl font-semibold tabular-nums${accent ? " text-emerald-600 dark:text-emerald-400" : ""}`}>{value}</span>
        {hint && <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

function Fact({ Icon, className = "", children }: { Icon: LucideIcon; className?: string; children: React.ReactNode }) {
  return <span className="flex items-center gap-1"><Icon className={`size-3.5 ${className}`} aria-hidden />{children}</span>;
}

/** Visit progress of the whole cycle: done, planned and still open. */
export function CycleDashboard({ cycle }: { cycle: CourseCycle }) {
  const f = useCycleForecast(cycle);
  if (!f) return null;
  const total = f.plannedVisits;
  const planned = Math.min(f.scheduledVisits, f.remainingVisits);
  const open = f.remainingVisits - planned;
  const pct = (n: number) => (total > 0 ? Math.min(100, (n / total) * 100) : 0);

  return (
    <section aria-label="Besuchsübersicht">
      <Card size="sm" className="shadow-md">
        <CardContent className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Besuche</span>
            <span>Standard <TargetEditor cycle={cycle} target={f.target} /> pro LAA</span>
          </div>
          <span className="text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{f.doneVisits} <span className="text-sm font-normal text-muted-foreground">von {total}</span></span>
          <div className="flex h-1.5 gap-0.5" role="progressbar" aria-valuenow={Math.round(pct(f.doneVisits))} aria-valuemin={0} aria-valuemax={100} aria-label="Besuche durchgeführt">
            <div className="rounded-full bg-emerald-500" style={{ width: `${pct(f.doneVisits)}%` }} />
            <div className="rounded-full bg-primary/50" style={{ width: `${pct(planned)}%` }} />
            <div className="min-w-0 flex-1 rounded-full bg-muted-foreground/30" />
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
            <li className="flex items-center gap-1"><Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden /><span className="font-medium text-foreground/80 tabular-nums">{f.doneVisits}</span> durchgeführt</li>
            <li className="flex items-center gap-1"><CalendarClock className="size-3.5 text-primary" aria-hidden /><span className="font-medium text-foreground/80 tabular-nums">{planned}</span> geplant</li>
            <li className="flex items-center gap-1"><Hourglass className="size-3.5 text-muted-foreground/60" aria-hidden /><span className="font-medium text-foreground/80 tabular-nums">{open}</span> offen</li>
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

/** Money of the cycle: what is settled, what is still expected. */
export function CostDashboard({ cycle }: { cycle: CourseCycle }) {
  const f = useCycleForecast(cycle);
  if (!f) return null;
  const visits = (n: number) => `${n} ${n === 1 ? "Besuch" : "Besuche"}`;
  const planned = Math.min(f.scheduledVisits, f.remainingVisits);

  return (
    <section aria-label="Kostenübersicht" className="grid gap-2 sm:grid-cols-2">
      {f.submitted.payout > 0 && <Tile
        label="Abgegeben"
        Icon={Wallet}
        accent
        value={`${money(f.submitted.payout)} €`}
        hint={
          <>
            <span>{visits(f.submitted.visits)} · {f.submitted.km} km</span>
            {f.submittedMissingKm > 0 && <Fact Icon={TriangleAlert} className="text-destructive">{f.submittedMissingKm} ohne km</Fact>}
          </>
        }
      />}
      {f.paid.payout > 0 && <Tile label="Abgerechnet" Icon={Wallet} accent value={`${money(f.paid.payout)} €`} hint={<><span>{visits(f.paid.visits)} · {f.paid.km} km</span>{f.paidMissingKm > 0 && <Fact Icon={TriangleAlert} className="text-destructive">{f.paidMissingKm} ohne km</Fact>}</>} />}
      <Tile
        label="Noch zu erwarten"
        Icon={TrendingUp}
        value={`≈ ${money(f.remainingPayout)} €`}
        hint={
          <>
            <span>{visits(f.remainingVisits)} · ≈ {f.remainingKm} km</span>
            {planned > 0 && <Fact Icon={CalendarClock} className="text-primary">{planned} geplant</Fact>}
            {f.unestimated > 0 && <Fact Icon={TriangleAlert}>{f.unestimated} LAA ohne Streckenberechnung, Betrag unvollständig</Fact>}
          </>
        }
      />
    </section>
  );
}
