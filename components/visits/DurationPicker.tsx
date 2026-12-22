"use client";

import { Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DURATION_CHOICES, endForNewStart } from "@/lib/calc/calc";

const label = (min: number) => `${String(min / 60).replace(".", ",")} Std.`;

/** Primary way to set the end time: click the end time that results from a typical visit length (2–5 h from the start). */
export function DurationPicker({ start, end, onPick }: { start: string; end: string; onPick: (end: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ende wählen">
      <span className="flex w-20 items-center gap-1.5 text-sm font-semibold"><Hourglass className="size-4 text-muted-foreground" aria-hidden />Ende</span>
      {DURATION_CHOICES.map((min) => {
        const e = start ? endForNewStart("", "", start, min) : null;
        if (start && !e) return null; // would run past midnight
        return (
          <Button key={min} type="button" size="sm" aria-label={e ? `Ende ${e}, ${label(min)}` : `${min} Minuten`} variant={e && e === end ? "default" : "outline"} disabled={!e} onClick={() => e && onPick(e)}>
            {e ?? "–"}
            <span className="text-xs font-normal opacity-70">{label(min)}</span>
          </Button>
        );
      })}
    </div>
  );
}
