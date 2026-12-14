import { NextResponse } from "next/server";

/** Hourly forecast for one day from Open-Meteo (no key needed); only coordinates and a date leave the server. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const lat = Number(p.get("lat"));
  const lon = Number(p.get("lon"));
  const date = p.get("date") ?? "";
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Europe%2FBerlin&start_date=${date}&end_date=${date}`;
  try {
    const r = await fetch(url, { next: { revalidate: 900 } });
    if (!r.ok) throw new Error(String(r.status));
    const h = (await r.json()).hourly;
    return NextResponse.json({ hours: h.time.map((t: string, i: number) => ({ hour: +t.slice(11, 13), temp: h.temperature_2m[i], rain: h.precipitation_probability[i], code: h.weather_code[i] })) });
  } catch {
    return NextResponse.json({ error: "Wetter nicht verfügbar" }, { status: 502 });
  }
}
