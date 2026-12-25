"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { addDays, format, parseISO, subDays } from "date-fns";
import { useLiveQuery } from "dexie-react-hooks";
import { Bike, Briefcase, CalendarDays, CalendarRange, Car, Clock, GraduationCap, Presentation, Route, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AddressField, emptyAddress } from "@/components/AddressField";
import { Field } from "@/components/Field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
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
import Link from "next/link";
import { InvoiceBadge } from "@/components/cycle/InvoiceBadge";
import { prepareGrossEdit } from "@/lib/calendar/travel";
import { GrossEditInfo } from "./GrossEditInfo";

const NONE = "__none__";

interface Props {
  /** existing visit to edit */
  visit?: Visit;
  originalVisit?: Visit;
  initialRemoveGross?: boolean;
  /** visit to copy into a new one (date left empty) */
  copyOf?: Visit;
  studentId?: string;
  /** called after save/cancel instead of navigating to /besuche (used inside dialogs) */
  onDone?: () => void;
  /** shown in the footer when editing; the caller confirms and deletes */
  onDelete?: (v: Visit) => void;
}

const PURPOSE_ICON = { Unterrichtsbesuch: GraduationCap, Seminarveranstaltung: Presentation, "sonstiges Dienstgeschäft": Briefcase } as const;

function Section({ icon: Icon, title }: { icon: typeof Clock; title: string }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary"><Icon className="size-4" aria-hidden /></span>
      {title}
    </h3>
  );
}

const num = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));

export function VisitForm({ visit, originalVisit, initialRemoveGross, copyOf, studentId, onDone, onDelete }: Props) {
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
    const invoice = visit?.invoiceId ? await db.invoices.get(visit.invoiceId) : undefined;
    return { profile, locations, cycleId, students, schools, invoice, visits: visits.filter((v) => isClaimed(v)) };
  }, [visit?.cycleId, visit?.invoiceId]);

  if (!data) return <p>Lädt …</p>;
  if (!data.cycleId) return <p>Bitte legen Sie zuerst Ihren Durchgang an.</p>;
  if (data.invoice?.completedAt) return (
    <div className="grid justify-items-start gap-3">
      <InvoiceBadge invoiceId={data.invoice.id} paidAt={(data.visits.find((v) => v.id === visit?.id) ?? visit)?.paidAt} />
      <p className="text-sm text-muted-foreground">Dieser Besuch ist schreibgeschützt. Öffnen Sie zum Ändern zuerst die zugehörige Abrechnung wieder.</p>
      <Button nativeButton={false} render={<Link href={`/abrechnung?invoice=${encodeURIComponent(data.invoice.id)}`} />}>Zur Abrechnung</Button>
    </div>
  );
  return <Inner key={visit?.id ?? copyOf?.id ?? "new"} data={{ ...data, cycleId: data.cycleId }} visit={visit} originalVisit={originalVisit} initialRemoveGross={initialRemoveGross} copyOf={copyOf} studentId={studentId} onDone={onDone} onDelete={onDelete} />;
}

interface Data {
  profile: TeacherProfile | undefined;
  locations: StartLocation[];
  students: Student[];
  schools: School[];
  visits: Visit[];
  cycleId: string;
}

function Inner({ data, visit, originalVisit, initialRemoveGross, copyOf, studentId, onDone, onDelete }: { data: Data } & Props) {
  const router = useRouter();
  const done = onDone ?? (() => router.push("/zyklus"));
  const { profile, locations, students, schools, visits } = data;
  const base = visit ?? copyOf;
  const defaultLoc = locations.find((l) => l.id === profile?.defaultStartLocationId);

  const [sid, setSid] = useState(base?.studentId ?? studentId ?? "");
  const [date, setDate] = useState(visit?.date ?? "");
  const [endDate, setEndDate] = useState(base?.endDate ?? "");
  const multiDay = !!endDate;
  const [purpose, setPurpose] = useState<Purpose>(base?.purpose ?? "Unterrichtsbesuch");
  const last = useState(() => (base ? null : lastTimes()))[0];
  const [startTime, setStart] = useState(base?.gross?.netStart ?? base?.startTime ?? last?.start ?? DEFAULT_START);
  const [endTime, setEnd] = useState(base?.gross?.netEnd ?? base?.endTime ?? endForNewStart("", "", last?.start ?? DEFAULT_START, last?.duration ?? FALLBACK_DURATION) ?? "");
  const [removeGross, setRemoveGross] = useState(initialRemoveGross ?? false);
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
  const [replace, setReplace] = useState<{ v: Visit; matchId: string; grossResult?: "unchanged" | "removed" | "recalculated" | "failed" } | null>(null);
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
    if (p !== "sonstiges Dienstgeschäft") setEndDate("");
    const end = !timesTouched || !endTime ? endForNewStart("", "", startTime, defaultDuration(profile, p)) : null;
    if (end) setEnd(end);
  }

  const cachedOneWay = useLiveQuery(
    () => (departure.address.street && destination.street ? getCachedOneWay(departure.address, destination) : undefined),
    [departure.address, destination],
  );
  const expectedKm = cachedOneWay === undefined ? undefined : roundTripKm(cachedOneWay);

  const standardVisitDuration = defaultDuration(profile, "Unterrichtsbesuch") ?? FALLBACK_DURATION;
  const unchangedGross = !removeGross && visit?.gross && visit.gross.netStart === startTime && visit.gross.netEnd === endTime && sameAddress(visit.departure, departure.address) && sameAddress(visit.destination, destination)
    ? visit.gross
    : undefined;
  const draft: Partial<Visit> = { id: visit?.id, studentId: sid || undefined, date, endDate: endDate || undefined, purpose, startTime, endTime, distanceKm: num(km), gross: unchangedGross };
  const warnings = useMemo(() => visitWarnings(draft, visits, expectedKm, standardVisitDuration), [draft.studentId, date, endDate, purpose, startTime, endTime, km, visits, expectedKm, standardVisitDuration]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: FieldErrors = {};
    const kmNum = num(km);
    if (kmNum === undefined) errs.distanceKm = "Bitte Kilometer eingeben.";
    const r = visitSchema.safeParse({
      date, endDate: endDate || undefined, purpose, startTime, endTime, vehicle,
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
    if (Object.keys(errs).some((k) => k !== "distanceKm" && k !== "date" && k !== "endDate" && k !== "startTime" && k !== "endTime" && k !== "purpose" && k !== "student")) setMoreOpen(true);
    if (Object.keys(errs).length || !r.success) {
      toast.error("Bitte die markierten Felder prüfen.");
      return;
    }
    const v: Visit = {
      ...visit,
      id: visit?.id ?? newId(),
      cycleId: data.cycleId,
      studentId: sid || undefined,
      date, endDate: endDate || undefined, purpose, startTime, endTime, vehicle,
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
      gross: undefined,
    };
    try {
      const source = originalVisit ?? visit;
      const prepared = source ? await prepareGrossEdit(source, v, removeGross) : { visit: v, result: "unchanged" as const };
      const match = await findPlannedMatch(prepared.visit.studentId, date, prepared.visit.id);
      if (match) return setReplace({ v: prepared.visit, matchId: match.id, grossResult: prepared.result });
      await persist(prepared.visit, undefined, prepared.result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Speichern fehlgeschlagen.");
    }
  }

  async function persist(v: Visit, replaceId?: string, grossResult?: "unchanged" | "removed" | "recalculated" | "failed") {
    if (replaceId) await deleteVisit(replaceId);
    await saveVisit(v);
    rememberTimes(v.gross?.netStart ?? v.startTime, v.gross?.netEnd ?? v.endTime);
    if (grossResult === "failed") toast.warning("Besuch gespeichert. Brutto-Zeit fehlt: Die Route konnte nicht berechnet werden.");
    else toast.success(grossResult === "recalculated" ? "Besuch gespeichert. Brutto-Zeit wurde neu berechnet." : "Besuch gespeichert.");
    done();
  }

  const studentItems = [{ value: NONE, label: "Ohne Lehramtsanwärter(in) (sonstiges)" }, ...students.map((s) => ({ value: s.id, label: s.name }))];

  return (
    <form onSubmit={submit} className="grid max-w-2xl gap-5" noValidate>
      {visit?.invoiceId && <InvoiceBadge invoiceId={visit.invoiceId} paidAt={visit.paidAt} />}
      <Section icon={CalendarDays} title="Termin" />
      <Field id="v-purpose" label="Anlass" error={errors.purpose}>
        <div id="v-purpose" role="radiogroup" aria-label="Anlass" className="grid gap-2 sm:grid-cols-3">
          {PURPOSES.map((p) => {
            const Icon = PURPOSE_ICON[p];
            return (
              <Button key={p} type="button" role="radio" aria-checked={purpose === p} variant={purpose === p ? "default" : "outline"} className="h-auto justify-start gap-2 whitespace-normal py-2 text-left" onClick={() => changePurpose(p)}>
                <Icon className="size-4 shrink-0" aria-hidden />{p}
              </Button>
            );
          })}
        </div>
      </Field>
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
      <Field id="v-date" label={multiDay ? "Von" : "Datum"} error={errors.date}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-48 flex-1"><DateInput id="v-date" value={date} onChange={setDate} /></div>
          <div className={multiDay ? "hidden" : "flex gap-2"} role="group" aria-label="Datum schnell wählen">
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
      {purpose === "sonstiges Dienstgeschäft" && (
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="v-multi" className="gap-1.5"><CalendarRange className="size-4 text-muted-foreground" aria-hidden />Mehrtägig</Label>
            <Switch id="v-multi" checked={multiDay} onCheckedChange={(on) => { setEndDate(on ? format(addDays(date ? parseISO(date) : new Date(), 1), "yyyy-MM-dd") : ""); setTouched(true); }} />
          </div>
          {multiDay && (
            <>
              <Field id="v-end-date" label="Bis" error={errors.endDate}><DateInput id="v-end-date" value={endDate} onChange={setEndDate} /></Field>
              <p className="text-sm text-muted-foreground">Hinfahrt am ersten, Rückfahrt am letzten Tag; die Kilometer werden entsprechend geteilt, die Aufwandsvergütung gilt je Tag.</p>
            </>
          )}
        </div>
      )}
      <div className="grid gap-2">
        {(visit?.gross || originalVisit?.gross) && <p className="text-sm font-medium">Unterrichtszeit</p>}
        <div className={multiDay ? "hidden" : "flex flex-wrap items-center gap-2 max-sm:hidden"} role="group" aria-label="Beginn schnell wählen">
          <span className="flex w-20 items-center gap-1.5 text-sm font-semibold"><Clock className="size-4 text-muted-foreground" aria-hidden />Beginn</span>
          {START_CHOICES.map((t) => (
            <Button key={t} type="button" size="sm" variant={startTime === t ? "default" : "outline"} onClick={() => { changeStart(t); setTouched(true); }}>
              {t}
            </Button>
          ))}
        </div>
        {(visit?.gross || originalVisit?.gross) && <GrossEditInfo visit={visit?.gross ? visit : originalVisit!} remove={removeGross} onRemoveChange={setRemoveGross} />}
        <div className={multiDay ? "hidden" : "max-sm:hidden"}><DurationPicker start={startTime} end={endTime} onPick={(v) => { setEnd(v); setTouched(true); }} /></div>
        <div className={multiDay ? "grid grid-cols-2 gap-4" : "grid grid-cols-2 gap-4 sm:hidden"}>
          <Field id="v-start-m" label="Beginn" error={errors.startTime}>
            <TypedInput id="v-start-m" value={startTime} onCommit={(v) => { changeStart(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
          </Field>
          <Field id="v-end-m" label="Ende" error={errors.endTime}>
            <TypedInput id="v-end-m" value={endTime} onCommit={(v) => { setEnd(v); setTouched(true); }} parse={parseTime} format={(v) => v} placeholder="HH:MM" inputMode="numeric" />
          </Field>
        </div>
        <details open={!!(errors.startTime || errors.endTime) || undefined} className={multiDay ? "hidden" : "text-sm max-sm:hidden"}>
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
        <Section icon={Route} title="Strecke" />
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
        <Label className="gap-1.5"><Car className="size-4 text-muted-foreground" aria-hidden />Fahrzeug</Label>
        <RadioGroup value={vehicle} onValueChange={(v) => setVehicle(v as Vehicle)} className="flex min-h-8 max-md:min-h-12 items-center gap-6 max-md:gap-8">
          <Label className="flex items-center gap-2"><RadioGroupItem value="car" /><Car className="size-4 text-muted-foreground" aria-hidden /> Auto</Label>
          <Label className="flex items-center gap-2"><RadioGroupItem value="two-wheeler" /><Bike className="size-4 text-muted-foreground" aria-hidden /> Zweirad</Label>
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
            <Button type="button" variant="outline" onClick={() => replace && persist(replace.v, undefined, replace.grossResult)}>Beide behalten</Button>
            <Button type="button" onClick={() => replace && persist(replace.v, replace.matchId, replace.grossResult)}>Ersetzen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
