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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLiveQuery } from "dexie-react-hooks";
import { getProfile, listStartLocations } from "@/lib/db/profile";
import { parseTime } from "@/lib/calc/parse";
import { TypedInput } from "./TypedInput";
import { chainCandidates, createVisits, deleteVisit, findPlannedMatch, saveVisit } from "@/lib/db/visits";
import { resolveRoundTrip } from "@/lib/distance/cache";
import { addressKey } from "@/lib/distance/distance";
import { dateDE } from "@/lib/format";
import type { Address, Student, Visit } from "@/lib/db/types";
import { db } from "@/lib/db/db";
import { SchoolSearch } from "@/components/cycle/SchoolSearch";
import { defaultDuration, FALLBACK_DURATION } from "@/lib/calc/calc";
import { teachingTimeWarning } from "@/lib/validation/warnings";
import { prepareGrossEdit } from "@/lib/calendar/travel";
import { GrossEditInfo } from "./GrossEditInfo";

const OTHER = "other";
const LAST = "last";
const CURRENT = "current";
import { MIN_DATE } from "@/lib/validation/schemas";

interface Props {
  student: Student | null;
  visit?: Visit;
  onClose: () => void;
  /** opens the full form (purpose, departure, vehicle, costs) for this student */
  onDetails?: (s: Student, visit?: Visit, originalVisit?: Visit, removeGross?: boolean) => void;
  onSaved?: (studentId: string) => void;
}

/** Quick-add: pick one or many dates, times come from the defaults, school and departure are filled automatically. */
export function MultiDateDialog({ student, visit, onClose, onDetails, onSaved }: Props) {
  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {student && <Body key={visit?.id ?? student.id} student={student} visit={visit} onClose={onClose} onDetails={onDetails} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ student, visit, onClose, onDetails, onSaved }: { student: Student; visit?: Visit; onClose: () => void; onDetails?: (s: Student, visit?: Visit, originalVisit?: Visit, removeGross?: boolean) => void; onSaved?: (id: string) => void }) {
  const [pickedDates, setDates] = useState<Date[] | null>(null);
  const [multi, setMulti] = useState(false);
  const [startTime, setStart] = useState(() => visit?.gross?.netStart ?? visit?.startTime ?? lastTimes().start);
  const [endTime, setEnd] = useState<string | null>(visit?.gross?.netEnd ?? visit?.endTime ?? null);
  const [removeGross, setRemoveGross] = useState(false);
  const [startChosen, setStartChosen] = useState(false);
  const [endChosen, setEndChosen] = useState(false);
  const [duration] = useState(() => lastTimes().duration);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState<{ visit: Visit; matchId: string; grossResult: "unchanged" | "removed" | "recalculated" | "failed" } | null>(null);
  const starts = useLiveQuery(async () => {
    const [own, schools, visits] = await Promise.all([
      db.schools.get(student.schoolId),
      db.schools.where("cycleId").equals(student.cycleId).toArray(),
      db.visits.where("cycleId").equals(student.cycleId).toArray(),
    ]);
    const newest = [...visits].sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime))[0];
    const profile = await getProfile();
    return { list: await listStartLocations(), def: profile.defaultStartLocationId, standardDuration: defaultDuration(profile, "Unterrichtsbesuch") ?? FALLBACK_DURATION, own: own?.address, schools, visits, lastDate: newest?.date };
  }, [student.cycleId, student.schoolId]);
  // the day of the latest visit is preselected until the user clicks
  const dates = pickedDates ?? (visit ? [parseISO(visit.date)] : starts?.lastDate ? [parseISO(starts.lastDate)] : []);
  const firstDay = dates.length ? format([...dates].sort((a, b) => +a - +b)[0], "yyyy-MM-dd") : "";
  // departure from the school of the latest same-day visit elsewhere; only offered when there is one
  const lastV = starts?.visits
    .filter((v) => v.id !== visit?.id && v.date === firstDay && !(starts.own && v.destination.street === starts.own.street && v.destination.city === starts.own.city))
    .sort((a, b) => b.startTime.localeCompare(a.startTime))[0];
  const last = lastV && {
    address: lastV.destination,
    name: starts?.schools.find((x) => x.address.street === lastV.destination.street && x.address.city === lastV.destination.city)?.name ?? "Vorherige Schule heute",
  };
  const [picked, setPicked] = useState<string>();
  const [query, setQuery] = useState("");
  const [otherAddr, setOtherAddr] = useState<Address>();
  const startId = picked === LAST && !last ? starts?.def : (picked ?? (visit ? CURRENT : last ? LAST : starts?.def));
  const startItems = [
    ...(visit ? [{ value: CURRENT, label: visit.departure.label || starts?.list.find((l) => l.id === visit.departureStartLocationId && addressKey(l.address) === addressKey(visit.departure))?.name || visit.departure.street || "Bisheriger Startort" }] : []),
    ...(last ? [{ value: LAST, label: last.name }] : []),
    ...(starts?.list ?? []).map((l) => ({ value: l.id, label: l.name })),
    { value: OTHER, label: "Schule suchen …" },
  ];
  const departure = startId === OTHER ? otherAddr : startId === LAST ? last?.address : undefined;

  const s = startTime;
  const e = endTime ?? endForNewStart("", "", s, duration) ?? "";
  const timeError = !s || !e ? "Bitte Beginn eingeben." : e <= s ? "Das Ende muss nach dem Beginn liegen." : "";
  const durationMinutes = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3, 5);
  const unchangedGross = !!visit?.gross && !removeGross && s === visit.gross.netStart && e === visit.gross.netEnd;
  const durationWarning = !unchangedGross && s && e && e > s && starts
    ? teachingTimeWarning(durationMinutes(e) - durationMinutes(s), starts.standardDuration)
    : undefined;
  const showEnd = !!visit || (dates.length > 0 && startChosen && !!s);
  const showDeparture = !!visit || (showEnd && endChosen && !timeError);
  const [chain, setChain] = useState<Record<string, Visit>>({});
  const [chained, setChained] = useState<string[]>([]);
  const dateKeys = dates.map((d) => format(d, "yyyy-MM-dd")).sort();
  const dateKey = dateKeys.join(",");

  useEffect(() => {
    if (visit || !s || !dateKey) return;
    let live = true;
    chainCandidates(student.id, dateKey.split(","), s).then((c) => live && setChain(c));
    return () => {
      live = false;
    };
  }, [student.id, dateKey, s, visit]);
  const shownChain = !visit && s && dateKey ? chain : {};

  async function editedVisit(allowMissingDistance = false) {
    if (!visit) throw new Error("Besuch nicht gefunden.");
    const location = startId === CURRENT ? undefined : starts?.list.find((l) => l.id === startId);
    const from = startId === CURRENT ? visit.departure : departure ?? location?.address;
    if (!from) throw new Error("Bitte einen Startort wählen.");
    const changed = addressKey(from) !== addressKey(visit.departure);
    const distance = changed ? await resolveRoundTrip(from, visit.destination) : visit.distanceKm;
    if (changed && distance == null && !allowMissingDistance && !visit.gross) throw new Error("Die Entfernung konnte nicht berechnet werden. Bitte geben Sie die Kilometer über „Mehr Angaben“ ein.");
    const draft: Visit = {
      ...visit,
      date: dateKeys[0],
      startTime: s,
      endTime: e,
      departure: from,
      departureStartLocationId: startId === CURRENT ? visit.departureStartLocationId : location?.id,
      distanceKm: distance ?? undefined,
      distanceSource: changed ? "computed" as const : visit.distanceSource,
      gross: undefined,
    };
    return prepareGrossEdit(visit, draft, removeGross);
  }

  async function save() {
    if (!dates.length || timeError || (startId === OTHER && !otherAddr)) return;
    setBusy(true);
    try {
      if (visit) {
        const updated = await editedVisit();
        const match = await findPlannedMatch(updated.visit.studentId, updated.visit.date, updated.visit.id);
        if (match) setReplace({ visit: updated.visit, matchId: match.id, grossResult: updated.result });
        else await persistEdit(updated.visit, undefined, updated.result);
        return;
      }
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

  async function persistEdit(updated: Visit, replaceId?: string, grossResult?: "unchanged" | "removed" | "recalculated" | "failed") {
    await db.transaction("rw", db.visits, db.invoices, async () => {
      if (replaceId) {
        const match = await findPlannedMatch(updated.studentId, updated.date, updated.id);
        if (match?.id !== replaceId) throw new Error("Der geplante Besuch hat sich geändert. Bitte prüfen Sie die Angaben erneut.");
        await deleteVisit(replaceId);
      }
      await saveVisit(updated);
    });
    rememberTimes(updated.gross?.netStart ?? updated.startTime, updated.gross?.netEnd ?? updated.endTime);
    onSaved?.(student.id);
    if (grossResult === "failed") toast.warning("Besuch gespeichert. Brutto-Zeit fehlt: Die Route konnte nicht berechnet werden.");
    else toast.success(grossResult === "recalculated" ? "Besuch gespeichert. Brutto-Zeit wurde neu berechnet." : "Besuch gespeichert.");
    onClose();
  }

  async function confirmEdit(replaceId?: string) {
    if (!replace) return;
    setBusy(true);
    try { await persistEdit(replace.visit, replaceId, replace.grossResult); setReplace(null); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  const departureField = (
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
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{visit ? "Besuch bearbeiten" : `Besuch bei ${student.name}`}</DialogTitle>
        <DialogDescription>{visit ? `Besuch bei ${student.name}: Datum und Angaben bearbeiten.` : "Ein oder mehrere Tage anklicken. Die Schule ist schon eingetragen."}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        {!visit && <div className="flex items-center justify-between gap-3">
          <Label htmlFor="qa-multi" className="gap-1.5"><CalendarDays className="size-4 text-muted-foreground" aria-hidden />Mehrere Tage auswählen</Label>
          <Switch
            id="qa-multi"
            checked={multi}
            onCheckedChange={(on) => { setMulti(on); if (!on) setDates(dates.slice(0, 1)); }}
          />
        </div>}
        {(() => {
          const common = {
            locale: de,
            disabled: { before: new Date(MIN_DATE) },
            className: "mx-auto",
            defaultMonth: visit ? parseISO(visit.date) : starts?.lastDate ? parseISO(starts.lastDate) : undefined,
          };
          const k = `${multi}-${starts?.lastDate ?? "none"}`;
          return multi ? (
            <Calendar key={k} {...common} mode="multiple" selected={dates} onSelect={(d) => setDates(d ?? [])} />
          ) : (
            <Calendar key={k} {...common} mode="single" selected={dates[0]} onSelect={(d) => setDates(d ? [d] : [])} />
          );
        })()}
        {visit?.gross && <p className="text-sm font-medium">Unterrichtszeit</p>}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Beginn schnell wählen">
          <span className="flex w-20 items-center gap-1.5 text-sm font-semibold"><Clock className="size-4 text-muted-foreground" aria-hidden />Beginn</span>
          {START_CHOICES.map((t) => (
            <Button key={t} type="button" size="sm" variant={(visit || startChosen) && s === t ? "default" : "outline"} onClick={() => { setEnd(endForNewStart(s, e, t, duration)); setStart(t); setStartChosen(true); if (t !== s) setEndChosen(false); }}>
              {t}
            </Button>
          ))}
        </div>
        {showEnd && <DurationPicker start={s} end={visit || endChosen ? e : ""} onPick={(value) => { setEnd(value); setEndChosen(true); }} />}
        <details open={!!timeError || undefined} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Uhrzeit manuell eingeben{showEnd ? ` (${s || "–"} – ${e || "–"})` : ""}</summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="grid gap-1">
              <Label htmlFor="qa-start">Beginn</Label>
              <TypedInput id="qa-start" value={s} onCommit={(v) => { setStart(v); setEnd(null); setStartChosen(true); if (v !== s) setEndChosen(false); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </div>
            {showEnd && <div className="grid gap-1">
              <Label htmlFor="qa-end">Ende</Label>
              <TypedInput id="qa-end" value={e} onCommit={(value) => { setEnd(value); setEndChosen(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </div>}
          </div>
        </details>
        {timeError && s && <p className="text-sm text-destructive">{timeError}</p>}
        {durationWarning && <Alert className="border-warning/40 bg-warning/10"><AlertDescription>{durationWarning}</AlertDescription></Alert>}
        {visit && <GrossEditInfo visit={visit} remove={removeGross} onRemoveChange={setRemoveGross} />}
        {showDeparture && Object.keys(shownChain).length > 0 && (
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
        {showDeparture && startItems.length > 1 && departureField}
        {showDeparture && <Button onClick={save} disabled={busy || !dates.length || !!timeError || (startId === OTHER && !otherAddr)}>
          {dates.length > 1 ? `${dates.length} Besuche speichern` : "Besuch speichern"}
        </Button>}
        {onDetails && (
          <Button variant="link" size="sm" className="justify-self-center text-muted-foreground" disabled={busy || (visit && (!dates.length || !!timeError || (startId === OTHER && !otherAddr)))} onClick={async () => {
            if (!visit) return onDetails(student);
            setBusy(true);
            try {
              const updated = await editedVisit(true);
              if (updated.result === "failed") toast.warning("Brutto-Zeit fehlt: Die Route konnte nicht berechnet werden.");
              onDetails(student, updated.visit, visit, removeGross);
            }
            catch (err) { toast.error(err instanceof Error ? err.message : "Angaben konnten nicht übernommen werden."); }
            finally { setBusy(false); }
          }}>
            Mehr Angaben (Anlass, Fahrzeug, Kosten)
          </Button>
        )}
      </div>
      <Dialog open={!!replace} onOpenChange={(open) => !open && setReplace(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Geplanten Besuch ersetzen?</DialogTitle>
            <DialogDescription>Für diese(n) Lehramtsanwärter(in) ist an diesem Tag schon ein Besuch geplant. Er wird durch Ihren Eintrag ersetzt.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => confirmEdit()}>Beide behalten</Button>
            <Button disabled={busy} onClick={() => confirmEdit(replace?.matchId)}>Ersetzen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
