"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, subDays } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AddressField, emptyAddress } from "@/components/AddressField";
import { Field } from "@/components/Field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db/db";
import { newId } from "@/lib/db/repositories";
import { deleteVisit, findPlannedMatch, sameDayPrevious, saveVisit, sortVisits } from "@/lib/db/visits";
import { DEFAULT_START, FALLBACK_DURATION, START_CHOICES, defaultDuration, endForNewStart, isClaimed } from "@/lib/calc/calc";
import { DurationPicker } from "./DurationPicker";
import { PURPOSES, type Address, type Purpose, type School, type StartLocation, type Student, type TeacherProfile, type Vehicle, type Visit } from "@/lib/db/types";
import { fieldErrors, type FieldErrors } from "@/lib/validation/errors";
import { addressSchema, visitSchema } from "@/lib/validation/schemas";
import { visitWarnings } from "@/lib/validation/warnings";
import { getCachedOneWay } from "@/lib/distance/cache";
import { roundTripKm } from "@/lib/distance/distance";
import { DepartureSelect, type Departure } from "./DepartureSelect";
import { DateInput } from "./DateInput";
import { TypedInput } from "./TypedInput";
import { lastTimes, rememberTimes } from "@/lib/lastTimes";
import { parseTime } from "@/lib/calc/parse";
import { DistanceField } from "./DistanceField";

const NONE = "__none__";

interface Props {
  /** existing visit to edit */
  visit?: Visit;
  /** visit to copy into a new one (date left empty) */
  copyOf?: Visit;
  studentId?: string;
  /** called after save/cancel instead of navigating to /besuche (used inside dialogs) */
  onDone?: () => void;
  /** shown in the footer when editing; the caller confirms and deletes */
  onDelete?: (v: Visit) => void;
}

const num = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));

export function VisitForm({ visit, copyOf, studentId, onDone, onDelete }: Props) {
  const data = useLiveQuery(async () => {
    const [profile, locations, cycle] = await Promise.all([
      db.profile.get("profile"),
      db.startLocations.toArray(),
      db.cycles.filter((c) => c.active).first(),
    ]);
    const cycleId = visit?.cycleId ?? cycle?.id;
    const [students, schools, visits] = cycleId
      ? await Promise.all([
          db.students.where("cycleId").equals(cycleId).toArray(),
          db.schools.where("cycleId").equals(cycleId).toArray(),
          db.visits.where("cycleId").equals(cycleId).toArray(),
        ])
      : [[], [], []];
    return { profile, locations, cycleId, students, schools, visits: visits.filter((v) => isClaimed(v)) };
  }, [visit?.cycleId]);

  if (!data) return <p>Lädt …</p>;
  if (!data.cycleId) return <p>Bitte legen Sie zuerst Ihren Durchgang an.</p>;
  return <Inner key={visit?.id ?? copyOf?.id ?? "new"} data={{ ...data, cycleId: data.cycleId }}   visit={visit} copyOf={copyOf} studentId={studentId} onDone={onDone} onDelete={onDelete} />;
}

interface Data {
  profile: TeacherProfile | undefined;
  locations: StartLocation[];
  students: Student[];
  schools: School[];
  visits: Visit[];
  cycleId: string;
}

function Inner({ data, visit, copyOf, studentId, onDone, onDelete }: { data: Data } & Props) {
  const router = useRouter();
  const done = onDone ?? (() => router.push("/zyklus"));
  const { profile, locations, students, schools, visits } = data;
  const base = visit ?? copyOf;
  const defaultLoc = locations.find((l) => l.id === profile?.defaultStartLocationId);

  const [sid, setSid] = useState(base?.studentId ?? studentId ?? "");
  const [date, setDate] = useState(visit?.date ?? "");
  const [purpose, setPurpose] = useState<Purpose>(base?.purpose ?? "Unterrichtsbesuch");
  const last = useState(() => (base ? null : lastTimes()))[0];
  const [startTime, setStart] = useState(base?.startTime ?? last?.start ?? DEFAULT_START);
  const [endTime, setEnd] = useState(base?.endTime ?? endForNewStart("", "", last?.start ?? DEFAULT_START, last?.duration ?? FALLBACK_DURATION) ?? "");
  const [timesTouched, setTouched] = useState(true);
  const [departure, setDeparture] = useState<Departure>(
    base
      ? { address: base.departure, startLocationId: base.departureStartLocationId }
      : defaultLoc
        ? { address: defaultLoc.address, startLocationId: defaultLoc.id }
        : { address: emptyAddress() },
  );
  const student = students.find((s) => s.id === sid);
  const schoolOf = schools.find((s) => s.id === student?.schoolId);
  const sameAddress = (a: Address, b: Address) => a.street === b.street && a.postcode === b.postcode && a.city === b.city;
  const [customDestination, setCustomDestination] = useState(() => {
    const s = schools.find((x) => x.id === students.find((st) => st.id === base?.studentId)?.schoolId);
    return !!base?.studentId && !!s && !sameAddress(base.destination, s.address);
  });
  const [ownDestination, setOwnDestination] = useState(base && (!base.studentId || customDestination) ? base.destination : emptyAddress());
  const destination = sid && schoolOf && !customDestination ? schoolOf.address : ownDestination;
  const [vehicle, setVehicle] = useState<Vehicle>(base?.vehicle ?? "car");
  const [km, setKm] = useState(base?.distanceKm ? String(base.distanceKm) : "");
  const [kmSource, setKmSource] = useState<"computed" | "manual">(base?.distanceSource ?? "computed");
  const [passengers, setPassengers] = useState(String(base?.passengers ?? 0));
  const [passengerKm, setPassengerKm] = useState(base?.passengerKm ? String(base.passengerKm) : "");
  const [ptCost, setPt] = useState(base?.publicTransportCost ? String(base.publicTransportCost) : "");
  const [otherCost, setOther] = useState(base?.otherCost ? String(base.otherCost) : "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [replace, setReplace] = useState<{ v: Visit; matchId: string } | null>(null);
  // extras stay folded unless they hold non-default data or a field needs fixing
  const [moreOpen, setMoreOpen] = useState(
    !!base && (base.vehicle !== "car" || base.passengers > 0 || !!base.publicTransportCost || !!base.otherCost),
  );

  const previous = date && startTime ? sameDayPrevious(visits, date, startTime, visit?.id) : undefined;

  // the end follows the start: current length is kept, else the default duration of the purpose
  function changeStart(next: string) {
    const end = endForNewStart(startTime, endTime, next, defaultDuration(profile, purpose));
    setStart(next);
    if (end) setEnd(end);
  }

  function changePurpose(p: Purpose) {
    setPurpose(p);
    const end = !timesTouched || !endTime ? endForNewStart("", "", startTime, defaultDuration(profile, p)) : null;
    if (end) setEnd(end);
  }

  const cachedOneWay = useLiveQuery(
    () => (departure.address.street && destination.street ? getCachedOneWay(departure.address, destination) : undefined),
    [departure.address, destination],
  );
  const expectedKm = cachedOneWay === undefined ? undefined : roundTripKm(cachedOneWay);

  const draft: Partial<Visit> = { id: visit?.id, studentId: sid || undefined, date, startTime, endTime, distanceKm: num(km) };
  const warnings = useMemo(() => visitWarnings(draft, visits, expectedKm), [draft.studentId, date, startTime, endTime, km, visits, expectedKm]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: FieldErrors = {};
    const kmNum = num(km);
    if (kmNum === undefined) errs.distanceKm = "Bitte Kilometer eingeben.";
    const r = visitSchema.safeParse({
      date, purpose, startTime, endTime, vehicle,
      distanceKm: kmNum ?? 0,
      passengers: Number(passengers || 0),
      passengerKm: num(passengerKm),
      publicTransportCost: num(ptCost),
      otherCost: num(otherCost),
    });
    if (!r.success) Object.assign(errs, { ...fieldErrors(r.error), ...errs });
    for (const [k, a] of [["departure", departure.address], ["destination", destination]] as const) {
      const ar = addressSchema.safeParse(a);
      if (!ar.success) for (const [kk, v] of Object.entries(fieldErrors(ar.error))) errs[`${k}.${kk}`] = v;
    }
    setErrors(errs);
    if (Object.keys(errs).some((k) => k !== "distanceKm" && k !== "date" && k !== "startTime" && k !== "endTime" && k !== "purpose" && k !== "student")) setMoreOpen(true);
    if (Object.keys(errs).length || !r.success) {
      toast.error("Bitte die markierten Felder prüfen.");
      return;
    }
    const v: Visit = {
      id: visit?.id ?? newId(),
      cycleId: data.cycleId,
      studentId: sid || undefined,
      date, purpose, startTime, endTime, vehicle,
      departure: departure.address,
      departureStartLocationId: departure.startLocationId,
      destination,
      distanceKm: r.data.distanceKm,
      distanceSource: kmSource,
      passengers: r.data.passengers,
      passengerKm: r.data.passengers > 0 ? r.data.passengerKm : undefined,
      publicTransportCost: r.data.publicTransportCost,
      otherCost: r.data.otherCost,
      settledAt: visit?.settledAt,
      paidAt: visit?.paidAt,
      excluded: visit?.excluded,
    };
    const match = await findPlannedMatch(v.studentId, date, v.id);
    if (match) return setReplace({ v, matchId: match.id });
    await persist(v);
  }

  async function persist(v: Visit, replaceId?: string) {
    if (replaceId) await deleteVisit(replaceId);
    await saveVisit(v);
    rememberTimes(v.startTime, v.endTime);
    toast.success("Besuch gespeichert.");
    done();
  }

  const studentItems = [{ value: NONE, label: "Ohne Lehramtsanwärter(in) (sonstiges)" }, ...students.map((s) => ({ value: s.id, label: s.name }))];
  const purposeItems = PURPOSES.map((p) => ({ value: p, label: p }));

  return (
    <form onSubmit={submit} className="grid max-w-2xl gap-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
      <Field id="v-student" label="Lehramtsanwärter(in)" error={errors.student}>
        <Select
          items={studentItems}
          value={sid || NONE}
          onValueChange={(v) => {
            const id = v === NONE ? "" : (v as string);
            setSid(id);
            const last = !timesTouched && id ? sortVisits(visits.filter((x) => x.studentId === id)).at(-1) : undefined;
            if (last) {
              setStart(last.startTime);
              setEnd(last.endTime);
              setTouched(true);
            }
          }}
        >
          <SelectTrigger id="v-student" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {studentItems.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field id="v-purpose" label="Anlass" error={errors.purpose}>
        <Select items={purposeItems} value={purpose} onValueChange={(v) => changePurpose(v as Purpose)}>
          <SelectTrigger id="v-purpose" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {purposeItems.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      </div>
      <Field id="v-date" label="Datum" error={errors.date}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-48 flex-1"><DateInput id="v-date" value={date} onChange={setDate} /></div>
          <div className="flex gap-2" role="group" aria-label="Datum schnell wählen">
            {[0, 1, 2].map((back) => {
              const d = format(subDays(new Date(), back), "yyyy-MM-dd");
              return (
                <Button key={back} type="button" size="sm" variant={date === d ? "default" : "outline"} onClick={() => setDate(d)}>
                  {["Heute", "Gestern", "Vorgestern"][back]}
                </Button>
              );
            })}
          </div>
        </div>
      </Field>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 max-sm:hidden" role="group" aria-label="Beginn schnell wählen">
          <span className="w-14 text-sm font-semibold">Beginn</span>
          {START_CHOICES.map((t) => (
            <Button key={t} type="button" size="sm" variant={startTime === t ? "default" : "outline"} onClick={() => { changeStart(t); setTouched(true); }}>
              {t}
            </Button>
          ))}
        </div>
        <div className="max-sm:hidden"><DurationPicker start={startTime} end={endTime} onPick={(v) => { setEnd(v); setTouched(true); }} /></div>
        <div className="grid grid-cols-2 gap-4 sm:hidden">
          <Field id="v-start-m" label="Beginn" error={errors.startTime}>
            <TypedInput id="v-start-m" value={startTime} onCommit={(v) => { changeStart(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
          </Field>
          <Field id="v-end-m" label="Ende" error={errors.endTime}>
            <TypedInput id="v-end-m" value={endTime} onCommit={(v) => { setEnd(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
          </Field>
        </div>
        <details open={!!(errors.startTime || errors.endTime) || undefined} className="text-sm max-sm:hidden">
          <summary className="cursor-pointer text-muted-foreground">Uhrzeit manuell eingeben ({startTime || "–"} – {endTime || "–"})</summary>
          <div className="mt-2 grid grid-cols-2 gap-4">
            <Field id="v-start" label="Beginn" error={errors.startTime}>
              <TypedInput id="v-start" value={startTime} onCommit={(v) => { changeStart(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </Field>
            <Field id="v-end" label="Ende" error={errors.endTime}>
              <TypedInput id="v-end" value={endTime} onCommit={(v) => { setEnd(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
            </Field>
          </div>
        </details>
      </div>
      <div className="grid gap-4 border-t pt-5">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <DepartureSelect
            locations={locations}
            defaultId={profile?.defaultStartLocationId}
            previous={previous}
            auto={!visit}
            value={departure}
            onChange={setDeparture}
            errors={errors}
          />
          {sid && schoolOf && !customDestination ? (
            <div className="grid gap-1">
              <span className="text-sm font-medium">Besuchsort</span>
              <p className="text-sm">{schoolOf.name}</p>
              <p className="text-sm text-muted-foreground">{schoolOf.address.street}, {schoolOf.address.postcode} {schoolOf.address.city}</p>
              <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => setCustomDestination(true)}>Anderer Ort für diesen Besuch</Button>
            </div>
          ) : (
            <div className="grid gap-2">
              <AddressField legend="Besuchsort" value={ownDestination} onChange={setOwnDestination} errors={errors} errorPrefix="destination" />
              {sid && schoolOf && (
                <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => setCustomDestination(false)}>Zurück zur Schule ({schoolOf.name})</Button>
              )}
            </div>
          )}
        </div>
        <DistanceField
          from={departure.address}
          to={destination}
          km={km}
          source={kmSource}
          onChange={(k, s) => { setKm(k); setKmSource(s); }}
          error={errors.distanceKm}
        />
      </div>
      <details open={moreOpen || undefined} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer py-2 max-md:py-3 text-sm font-medium text-muted-foreground hover:text-foreground">
          Mehr Angaben <span className="font-normal">(Fahrzeug, Mitfahrende, Kosten)</span>
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div className="grid content-start gap-2">
        <Label>Fahrzeug</Label>
        <RadioGroup value={vehicle} onValueChange={(v) => setVehicle(v as Vehicle)} className="flex min-h-8 max-md:min-h-12 items-center gap-6 max-md:gap-8">
          <Label className="flex items-center gap-2"><RadioGroupItem value="car" /> Auto</Label>
          <Label className="flex items-center gap-2"><RadioGroupItem value="two-wheeler" /> Zweirad</Label>
        </RadioGroup>
      </div>
        <Field id="v-pass" label="Mitfahrende Personen (0–10)" error={errors.passengers}>
          <Input id="v-pass" type="number" min={0} max={10} value={passengers} onChange={(e) => setPassengers(e.target.value)} />
        </Field>
        {Number(passengers) > 0 && (
          <Field id="v-pkm" label="Kilometer mit Mitfahrenden" error={errors.passengerKm}>
            <Input id="v-pkm" type="number" min={1} max={2000} value={passengerKm} onChange={(e) => setPassengerKm(e.target.value)} />
          </Field>
        )}
        <Field id="v-pt" label="Öffentliche Verkehrsmittel (€)" error={errors.publicTransportCost}>
          <Input id="v-pt" inputMode="decimal" value={ptCost} onChange={(e) => setPt(e.target.value)} />
        </Field>
        <Field id="v-other" label="Sonstige Kosten, z. B. Parken (€)" error={errors.otherCost}>
          <Input id="v-other" inputMode="decimal" value={otherCost} onChange={(e) => setOther(e.target.value)} />
        </Field>
        </div>
      </details>
      {warnings.map((w) => (
        <Alert key={w}><AlertDescription>{w}</AlertDescription></Alert>
      ))}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        {visit && onDelete && (
          <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" title="Besuch löschen, z. B. wenn er ausgefallen ist" onClick={() => onDelete(visit)}>
            <Trash2 className="size-4" aria-hidden />Löschen
          </Button>
        )}
        <Button type="button" variant="outline" onClick={done}>Abbrechen</Button>
        <Button type="submit">Speichern</Button>
      </div>
      <Dialog open={!!replace} onOpenChange={(o) => !o && setReplace(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Geplanten Besuch ersetzen?</DialogTitle>
            <DialogDescription>Für diese(n) Lehramtsanwärter(in) ist an diesem Tag schon ein Besuch geplant. Er wird durch Ihren Eintrag ersetzt.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => replace && persist(replace.v)}>Beide behalten</Button>
            <Button type="button" onClick={() => replace && persist(replace.v, replace.matchId)}>Ersetzen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
