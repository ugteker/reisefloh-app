"use client";

import { useEffect, useState } from "react";
import { de } from "date-fns/locale";
import { format, parseISO } from "date-fns";
import { CalendarDays, Clock, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { START_CHOICES, endForNewStart } from "@/lib/calc/calc";
import { DurationPicker } from "./DurationPicker";
import { lastTimes, rememberTimes } from "@/lib/lastTimes";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLiveQuery } from "dexie-react-hooks";
import { getProfile, listStartLocations } from "@/lib/db/profile";
import { parseTime } from "@/lib/calc/parse";
import { TypedInput } from "./TypedInput";
import { chainCandidates, createVisits } from "@/lib/db/visits";
import { dateDE } from "@/lib/format";
import type { Address, Student, Visit } from "@/lib/db/types";
import { db } from "@/lib/db/db";
import { SchoolSearch } from "@/components/cycle/SchoolSearch";

const OTHER = "other";
const LAST = "last";
import { MIN_DATE } from "@/lib/validation/schemas";

interface Props {
  student: Student | null;
  onClose: () => void;
  /** opens the full form (purpose, departure, vehicle, costs) for this student */
  onDetails?: (s: Student) => void;
  onSaved?: (studentId: string) => void;
}

/** Quick-add: pick one or many dates, times come from the defaults, school and departure are filled automatically. */
export function MultiDateDialog({ student, onClose, onDetails, onSaved }: Props) {
  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {student && <Body key={student.id} student={student} onClose={onClose} onDetails={onDetails} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ student, onClose, onDetails, onSaved }: { student: Student; onClose: () => void; onDetails?: (s: Student) => void; onSaved?: (id: string) => void }) {
  const [pickedDates, setDates] = useState<Date[] | null>(null);
  const [multi, setMulti] = useState(false);
  const [startTime, setStart] = useState(() => lastTimes().start);
  const [endTime, setEnd] = useState<string | null>(null);
  const [duration] = useState(() => lastTimes().duration);
  const [busy, setBusy] = useState(false);
  const starts = useLiveQuery(async () => {
    const [own, schools, visits] = await Promise.all([
      db.schools.get(student.schoolId),
      db.schools.where("cycleId").equals(student.cycleId).toArray(),
      db.visits.where("cycleId").equals(student.cycleId).toArray(),
    ]);
    const newest = [...visits].sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime))[0];
    return { list: await listStartLocations(), def: (await getProfile()).defaultStartLocationId, own: own?.address, schools, visits, lastDate: newest?.date };
  }, [student.cycleId, student.schoolId]);
  // the day of the latest visit is preselected until the user clicks
  const dates = pickedDates ?? (starts?.lastDate ? [parseISO(starts.lastDate)] : []);
  const firstDay = dates.length ? format([...dates].sort((a, b) => +a - +b)[0], "yyyy-MM-dd") : "";
  // departure from the school of the latest same-day visit elsewhere; only offered when there is one
  const lastV = starts?.visits
    .filter((v) => v.date === firstDay && !(starts.own && v.destination.street === starts.own.street && v.destination.city === starts.own.city))
    .sort((a, b) => b.startTime.localeCompare(a.startTime))[0];
  const last = lastV && {
    address: lastV.destination,
    name: starts?.schools.find((x) => x.address.street === lastV.destination.street && x.address.city === lastV.destination.city)?.name ?? "Vorherige Schule heute",
  };
  const [picked, setPicked] = useState<string>();
  const [query, setQuery] = useState("");
  const [otherAddr, setOtherAddr] = useState<Address>();
  const startId = picked === LAST && !last ? starts?.def : (picked ?? (last ? LAST : starts?.def));
  const startItems = [
    ...(last ? [{ value: LAST, label: last.name }] : []),
    ...(starts?.list ?? []).map((l) => ({ value: l.id, label: l.name })),
    { value: OTHER, label: "Schule suchen …" },
  ];
  const departure = startId === OTHER ? otherAddr : startId === LAST ? last?.address : undefined;

  const s = startTime;
  const e = endTime ?? endForNewStart("", "", s, duration) ?? "";
  const timeError = !s || !e ? "Bitte Beginn eingeben." : e <= s ? "Das Ende muss nach dem Beginn liegen." : "";
  const [chain, setChain] = useState<Record<string, Visit>>({});
  const [chained, setChained] = useState<string[]>([]);
  const dateKeys = dates.map((d) => format(d, "yyyy-MM-dd")).sort();
  const dateKey = dateKeys.join(",");

  useEffect(() => {
    if (!s || !dateKey) return;
    let live = true;
    chainCandidates(student.id, dateKey.split(","), s).then((c) => live && setChain(c));
    return () => {
      live = false;
    };
  }, [student.id, dateKey, s]);
  const shownChain = s && dateKey ? chain : {};

  async function save() {
    if (!dates.length || timeError || (startId === OTHER && !otherAddr)) return;
    setBusy(true);
    try {
      const chainDates = chained.filter((d) => d in shownChain);
      const { created, skipped, replaced } = await createVisits({
        studentId: student.id,
        dates: dateKeys,
        startTime: s,
        endTime: e,
        startLocationId: departure ? undefined : startId,
        departure,
        chainDates,
      });
      rememberTimes(s, e);
      onSaved?.(student.id);
      toast.success(
        `${created.length} Besuch${created.length === 1 ? "" : "e"} gespeichert.` +
          (chainDates.length ? ` ${chainDates.length} ab vorherigem Besuch.` : "") +
          (skipped.length ? ` ${skipped.length} schon vorhanden.` : "") +
          (replaced ? ` ${replaced} geplante ersetzt.` : ""),
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Besuch bei {student.name}</DialogTitle>
        <DialogDescription>Ein oder mehrere Tage anklicken. Die Schule ist schon eingetragen.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="qa-multi" className="gap-1.5"><CalendarDays className="size-4 text-muted-foreground" aria-hidden />Mehrere Tage auswählen</Label>
          <Switch
            id="qa-multi"
            checked={multi}
            onCheckedChange={(on) => { setMulti(on); if (!on) setDates(dates.slice(0, 1)); }}
          />
        </div>
        {(() => {
          const common = {
            locale: de,
            disabled: { before: new Date(MIN_DATE) },
            className: "mx-auto",
            defaultMonth: starts?.lastDate ? parseISO(starts.lastDate) : undefined,
          };
          const k = `${multi}-${starts?.lastDate ?? "none"}`;
          return multi ? (
            <Calendar key={k} {...common} mode="multiple" selected={dates} onSelect={(d) => setDates(d ?? [])} />
          ) : (
            <Calendar key={k} {...common} mode="single" selected={dates[0]} onSelect={(d) => setDates(d ? [d] : [])} />
          );
        })()}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Beginn schnell wählen">
          <span className="flex w-20 items-center gap-1.5 text-sm font-semibold"><Clock className="size-4 text-muted-foreground" aria-hidden />Beginn</span>
          {START_CHOICES.map((t) => (
            <Button key={t} type="button" size="sm" variant={s === t ? "default" : "outline"} onClick={() => { setEnd(endForNewStart(s, e, t, duration)); setStart(t); }}>
              {t}
            </Button>
          ))}
        </div>
        <DurationPicker start={s} end={e} onPick={setEnd} />
        <details open={!!timeError || undefined} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Uhrzeit manuell eingeben ({s || "–"} – {e || "–"})</summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="grid gap-1">
              <Label htmlFor="qa-start">Beginn</Label>
              <TypedInput id="qa-start" value={s} onCommit={(v) => { setStart(v); setEnd(null); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="qa-end">Ende</Label>
              <TypedInput id="qa-end" value={e} onCommit={setEnd} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </div>
          </div>
        </details>
        {timeError && s && <p className="text-sm text-destructive">{timeError}</p>}
        {Object.keys(shownChain).length > 0 && (
          <Alert>
            <AlertTitle>Schon ein Besuch am selben Tag</AlertTitle>
            <AlertDescription className="grid gap-2">
              {Object.entries(shownChain).map(([date, prev]) => (
                <div key={date} className="flex items-center gap-2">
                  <Checkbox
                    id={`chain-${date}`}
                    checked={chained.includes(date)}
                    onCheckedChange={(on) => setChained((c) => (on ? [...c, date] : c.filter((d) => d !== date)))}
                  />
                  <Label htmlFor={`chain-${date}`} className="font-normal">
                    {dateDE(date)}: Start ab {prev.destination.label || prev.destination.street} ({prev.endTime} Uhr) statt ab Standard-Startort
                  </Label>
                </div>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {startItems.length > 1 && (
          <div className="grid gap-1">
            <Label htmlFor="qa-from" className="gap-1.5"><MapPin className="size-4 text-muted-foreground" aria-hidden />Abfahrt ab</Label>
            <Select items={startItems} value={startId ?? null} onValueChange={(v) => setPicked(v as string)}>
              <SelectTrigger id="qa-from" className="w-full"><SelectValue placeholder="Startort wählen" /></SelectTrigger>
              <SelectContent>
                {startItems.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {startId === OTHER && (
              <SchoolSearch value={query} onChange={(q) => { setQuery(q); setOtherAddr(undefined); }} onPick={(n, a) => { setQuery(n); setOtherAddr(a); }} />
            )}
          </div>
        )}
        <Button onClick={save} disabled={busy || !dates.length || !!timeError || (startId === OTHER && !otherAddr)}>
          {dates.length > 1 ? `${dates.length} Besuche speichern` : "Besuch speichern"}
        </Button>
        {onDetails && (
          <Button variant="link" size="sm" className="justify-self-center text-muted-foreground" onClick={() => onDetails(student)}>
            Mehr Angaben (Anlass, Fahrzeug, Kosten)
          </Button>
        )}
      </div>
    </>
  );
}
