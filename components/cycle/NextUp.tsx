"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { addDays, format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import { ArrowRight, Backpack, CalendarClock, ChevronDown, ChevronUp, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Navigation, Sun, Car, House, NotebookPen, School } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db/db";
import { addressKey } from "@/lib/distance/distance";
import { resolveOneWayMin } from "@/lib/distance/cache";
import { routeUrl, upcomingVisits, UPCOMING_COLLAPSED } from "@/lib/calc/upcoming";
import { departureFor, returnFor } from "@/lib/calc/departure";
import { visitProgress, type Phase } from "@/lib/calc/progress";
import { storedBuffers } from "@/lib/calendar/travel";
import { describeWeather, forecastAt, type Weather } from "@/lib/weather";

const WEATHER_ICONS = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };

const PHASES: Record<Phase, { label: string; Icon: typeof Car }> = {
  drive: { label: "Anfahrt", Icon: Car },
  prep: { label: "Vorbereitung", Icon: Backpack },
  visit: { label: "Unterricht", Icon: School },
  post: { label: "Nachbereitung", Icon: NotebookPen },
  onward: { label: "Weiterfahrt", Icon: Car },
  back: { label: "Rückfahrt", Icon: House },
};

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`);

/** Subtle timeline of a visit: one thin segment and icon per phase, the current phase highlighted and labelled. */
function DayProgress({ progress }: { progress: NonNullable<ReturnType<typeof visitProgress>> }) {
  const [open, setOpen] = useState(false);
  const { label } = PHASES[progress.current];
  return (
    <div className="grid gap-0.5 pb-1" data-testid="day-progress">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label}, noch ${duration(progress.minutesLeft)}; zu Hause ${progress.homeAt}, noch ${duration(progress.totalLeft)}. Phasen ${open ? "ausblenden" : "anzeigen"}`}
        onClick={() => setOpen((o) => !o)}
        className="flex gap-0.5 rounded-sm text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {progress.segments.map((s) => {
          const { label: name, Icon } = PHASES[s.phase];
          const active = s.phase === progress.current;
          return (
            <div key={s.phase} style={{ flexGrow: s.minutes }} className="grid min-w-4 basis-0 justify-items-center gap-0.5" title={name}>
              <Icon className={`size-3 ${active ? "text-primary" : "text-muted-foreground/40"}`} aria-hidden />
              <div className="h-1 w-full overflow-hidden rounded-full bg-primary/15">
                <div className="h-full rounded-full bg-primary/60" style={{ width: `${s.done * 100}%` }} />
              </div>
            </div>
          );
        })}
      </button>
      <div className="grid text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground/80">{label} · noch {duration(progress.minutesLeft)}</span>
        <span className="flex items-center gap-1"><House className="size-3" aria-hidden />Gesamt noch {duration(progress.totalLeft)} · zu Hause {progress.homeAt}</span>
      </div>
      {open && (
        <ul className="mt-1 grid gap-0.5 rounded-md bg-muted/40 px-2 py-1.5 text-[11px]" data-testid="day-progress-phases">
          {progress.segments.map((s) => {
            const { label: name, Icon } = PHASES[s.phase];
            const active = s.phase === progress.current;
            return (
              <li key={s.phase} className={`flex items-center gap-1.5 ${active ? "font-medium text-foreground" : s.done >= 1 ? "text-muted-foreground/60 line-through" : "text-muted-foreground"}`}>
                <Icon className="size-3" aria-hidden />
                <span className="flex-1">{name}</span>
                <span>{duration(s.minutes)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Upcoming planned visits with a route link, or an example when none are due. */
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
    const wanted = next.slice(0, expanded ? next.length : UPCOMING_COLLAPSED);
    for (const v of next.filter((x) => x.date === next[0]?.date)) if (!wanted.includes(v)) wanted.push(v);
    for (const v of wanted) {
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
  const first = data?.next[0];
  const today = format(now, "yyyy-MM-dd");
  const tomorrow = format(addDays(now, 1), "yyyy-MM-dd");
  const departure = first && (first.date === today || first.date === tomorrow)
    ? departureFor(first, data.legs.get(first.id)?.min, storedBuffers().prep)
    : undefined;
  const lastOfDay = first && data ? data.next.filter((v) => v.date === first.date).at(-1) : undefined;
  const homeAt = departure && lastOfDay ? returnFor(lastOfDay, data?.legs.get(lastOfDay.id)?.min, storedBuffers().post) : undefined;
  // today's visits are done once the way home is over; the departure hint would be stale
  const dayOver = first?.date === today && !!homeAt && homeAt <= format(now, "HH:mm");
  const progressOf = (v: NonNullable<typeof first>) => {
    if (!data) return undefined;
    const sameDay = data.next.filter((x) => x.date === v.date);
    const i = sameDay.indexOf(v);
    const last = sameDay.at(-1)!;
    const buffers = storedBuffers();
    const next = sameDay[i + 1];
    return visitProgress(v, data.legs.get(v.id)?.min, buffers, now, {
      hasPrevious: i > 0,
      nextDriveMin: next ? (data.legs.get(next.id)?.min ?? 0) : undefined,
      homeAt: returnFor(last, data.legs.get(last.id)?.min, buffers.post),
    });
  };
  const firstProgress = first ? progressOf(first) : undefined;
  const lat = first?.destination.lat;
  const lon = first?.destination.lon;
  const [weather, setWeather] = useState<{ key: string; value: Weather } | null>(null);
  const weatherKey = departure && lat !== undefined && lon !== undefined && first ? `${first.id}|${first.date}|${departure.teachStart}` : "";
  useEffect(() => {
    if (!weatherKey || !first || lat === undefined || lon === undefined || !departure) return;
    let live = true;
    void forecastAt(lat, lon, first.date, departure.teachStart).then((w) => { if (live && w) setWeather({ key: weatherKey, value: w }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weatherKey]);
  if (!data) return null;
  if (!data.next.length) return (
    <section aria-label="Als Nächstes">
      <Card size="sm" className="shadow-md">
        <CardContent className="grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-muted-foreground" aria-hidden />Als Nächstes</h2>
          <p className="text-sm text-muted-foreground">Noch keine kommenden Besuche geplant. Tragen Sie Termine frühzeitig ein und sehen Sie hier Ihre nächsten Besuche, Route und – soweit verfügbar – Abfahrtszeit und Wetter.</p>
          <div className="grid gap-2 rounded-md border border-dashed bg-muted/30 p-3 text-sm text-muted-foreground">
            <span className="text-xs font-medium">Beispiel</span>
            <div className="flex items-center gap-3">
              <span className="grid min-w-12 justify-items-center rounded-md bg-muted py-1 leading-tight font-semibold">Di<small className="text-[10px] font-normal">15.03.</small></span>
              <span className="min-w-0"><span className="block font-medium">Alex Beispiel · 09:00</span><span className="block text-xs">Beispielschule</span></span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="flex items-center gap-1"><Car className="size-3.5" aria-hidden />Abfahrt 08:15</span>
              <span className="flex items-center gap-1"><Navigation className="size-3.5" aria-hidden />Route</span>
              <span className="flex items-center gap-1"><CloudSun className="size-3.5" aria-hidden />Wetter</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
  const shownWeather = weather?.key === weatherKey ? weather.value : undefined;
  const WeatherIcon = shownWeather ? WEATHER_ICONS[describeWeather(shownWeather.code).kind] : undefined;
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
          {dayOver && (
            <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground" data-testid="day-over">Heute erledigt · zurück zu Hause seit {homeAt}</p>
          )}
          {first && departure && !firstProgress && !dayOver && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md bg-primary/10 px-3 py-2 text-sm" data-testid="departure">
              <div className="grid">
                <span className="flex items-center gap-2 font-semibold"><Car className="size-4" aria-hidden />
                  {first.date === today && departure.leaveAt <= format(now, "HH:mm") ? "Jetzt losfahren" : `${first.date === today ? "Heute" : "Morgen"} losfahren um ${departure.leaveAt}`}
                </span>
                <span className="text-xs text-muted-foreground">
                  Unterricht {departure.teachStart} · {departure.driveMin} min Fahrt{departure.prepMin ? ` + ${departure.prepMin} min Vorbereitung` : ""}
                </span>
                {homeAt && <span className="text-xs text-muted-foreground" data-testid="return-home">Zurück zu Hause ca. {homeAt}</span>}
              </div>
              {shownWeather && WeatherIcon && (
                <span className="flex items-center gap-1.5 text-xs" title="Wetter am Zielort zu Unterrichtsbeginn">
                  <WeatherIcon className="size-4" aria-hidden />
                  {describeWeather(shownWeather.code).label}, {Math.round(shownWeather.temp)} °C{shownWeather.rain >= 30 ? ` · ${Math.round(shownWeather.rain)} % Regen` : ""}
                </span>
              )}
            </div>
          )}
          <ul className="grid max-h-80 divide-y overflow-y-auto">
            {shown.map((v) => {
              const d = parseISO(v.date);
              const isToday = v.date === format(now, "yyyy-MM-dd");
              const place = v.destination.label ?? v.destination.city;
              const leg = data.legs.get(v.id);
              const km = leg?.km !== undefined ? Math.round(leg.km * 10) / 10 : undefined;
              const dur = leg?.min !== undefined ? ` (${Math.round(leg.min)} min)` : "";
              const progress = progressOf(v);
              return (
                <li key={v.id} className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2">
                  <div className="flex items-center gap-3">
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
                  </div>
                  {progress && <DayProgress progress={progress} />}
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
