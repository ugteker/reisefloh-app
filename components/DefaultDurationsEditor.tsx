"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_START, FALLBACK_DURATION, defaultDuration } from "@/lib/calc/calc";
import { saveBuffers, storedBuffers } from "@/lib/calendar/travel";
import { getProfile, saveProfile } from "@/lib/db/profile";
import { PURPOSES, type Purpose } from "@/lib/db/types";

export function DefaultDurationsEditor() {
  const [mins, setMins] = useState<Partial<Record<Purpose, string>>>({});

  const [buffers, setBuffers] = useState({ prep: "30", post: "60" });

  useEffect(() => {
    getProfile().then((p) => {
      const b = storedBuffers();
      setBuffers({ prep: String(b.prep), post: String(b.post) });
      const m: Partial<Record<Purpose, string>> = {};
      for (const x of PURPOSES) {
        const d = defaultDuration(p, x);
        if (d) m[x] = String(d);
      }
      setMins(m);
    });
  }, []);

  async function save() {
    const clean: Partial<Record<Purpose, number>> = {};
    for (const p of PURPOSES) {
      const n = Number(mins[p]);
      if (mins[p]?.trim()) {
        if (!Number.isInteger(n) || n < 5 || n > 720) return toast.error(`${p}: Dauer zwischen 5 und 720 Minuten angeben.`);
        clean[p] = n;
      }
    }
    const prep = Number(buffers.prep);
    const post = Number(buffers.post);
    if (!Number.isInteger(prep) || prep < 0 || prep > 240) return toast.error("UB Vorbereitung: 0 bis 240 Minuten angeben.");
    if (!Number.isInteger(post) || post < 0 || post > 240) return toast.error("Nachbesprechung: 0 bis 240 Minuten angeben.");
    saveBuffers({ prep, post });
    await saveProfile({ defaultDurations: clean, defaultTimes: undefined });
    toast.success("Standarddauer gespeichert.");
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Typische Dauer je Anlass. Bei neuen Besuchen geben Sie nur den Beginn ein, das Ende wird vorausgefüllt und kann geändert werden.
      </p>
      {PURPOSES.map((p) => {
        const d = Number(mins[p]) || FALLBACK_DURATION;
        const [h, m] = DEFAULT_START.split(":").map(Number);
        const end = h * 60 + m + d;
        const preview = `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
        return (
          <div key={p} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3">
            <div className="grid">
              <span className="text-sm font-medium">{p}</span>
              <span className="text-xs text-muted-foreground">Vorbelegung: {DEFAULT_START}–{preview}{mins[p]?.trim() ? "" : " (Standard)"}</span>
            </div>
            <Input aria-label={`${p} Dauer in Minuten`} type="number" min={5} max={720} step={5} placeholder={String(FALLBACK_DURATION)} value={mins[p] ?? ""} onChange={(e) => setMins((s) => ({ ...s, [p]: e.target.value }))} />
          </div>
        );
      })}
      {([["prep", "UB Vorbereitung", "Vor der Ankunft; Teil der Brutto- und Anfahrtsberechnung."], ["post", "Nachbesprechung", "Nach dem Unterricht, vor der Rückfahrt."]] as const).map(([k, label, hint]) => (
        <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3">
          <div className="grid">
            <span className="text-sm font-medium">{label}</span>
            <span className="text-xs text-muted-foreground">{hint}</span>
          </div>
          <Input aria-label={`${label} in Minuten`} type="number" min={0} max={240} step={5} value={buffers[k]} onChange={(e) => setBuffers((s) => ({ ...s, [k]: e.target.value }))} />
        </div>
      ))}
      <div><Button onClick={save}>Speichern</Button></div>
    </div>
  );
}
