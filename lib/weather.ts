export interface Weather {
  temp: number;
  /** Rain probability in percent. */
  rain: number;
  code: number;
}

const cache = new Map<string, Promise<Weather | null>>();

/** Forecast for a place at the given hour of a day; null when unavailable (offline, out of range). Cached per place, day and hour. */
export function forecastAt(lat: number, lon: number, date: string, time: string): Promise<Weather | null> {
  const hour = +time.slice(0, 2);
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${date},${hour}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = fetch(`/api/weather?lat=${lat}&lon=${lon}&date=${date}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { hours?: { hour: number; temp: number; rain: number; code: number }[] } | null) => {
        const h = j?.hours?.find((x) => x.hour === hour);
        return h && typeof h.temp === "number" ? { temp: h.temp, rain: h.rain ?? 0, code: h.code } : null;
      })
      .catch(() => null);
    cache.set(key, hit);
    void hit.then((w) => { if (!w) cache.delete(key); });
  }
  return hit;
}

/** WMO weather code to a short German label and an icon kind. */
export function describeWeather(code: number): { label: string; kind: "sun" | "partly" | "cloud" | "fog" | "rain" | "snow" | "storm" } {
  if (code === 0) return { label: "Klar", kind: "sun" };
  if (code <= 2) return { label: "Heiter", kind: "partly" };
  if (code === 3) return { label: "Bewölkt", kind: "cloud" };
  if (code <= 48) return { label: "Nebel", kind: "fog" };
  if (code <= 57) return { label: "Nieselregen", kind: "rain" };
  if (code <= 67) return { label: "Regen", kind: "rain" };
  if (code <= 77) return { label: "Schnee", kind: "snow" };
  if (code <= 82) return { label: "Schauer", kind: "rain" };
  if (code <= 86) return { label: "Schneeschauer", kind: "snow" };
  return { label: "Gewitter", kind: "storm" };
}
