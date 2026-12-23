import type { Visit } from "@/lib/db/types";
import { holidayName, isWeekend } from "@/lib/calc/holidays";

const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const durationText = (value: number) => {
  const hours = Math.floor(value / 60);
  const remainder = value % 60;
  return [hours ? `${hours} Std.` : "", remainder ? `${remainder} Min.` : ""].filter(Boolean).join(" ");
};

export function teachingTimeWarning(duration: number, standardDuration: number): string | undefined {
  if (standardDuration <= 0 || Math.abs(duration - standardDuration) <= standardDuration * 0.5) return;
  return `Die eingegebene UB-Zeit (${durationText(duration)}) weicht deutlich von Ihrer Standarddauer (${durationText(standardDuration)}) ab. Bitte prüfen Sie, ob nur die reine Unterrichtsbesuchszeit eingetragen ist. Bruttozeiten passen Sie mit „Brutto berechnen“ an.`;
}

/** Non-blocking hints; never prevent saving. expectedKm = cached round trip for the chosen addresses. */
export function visitWarnings(draft: Partial<Visit>, others: Visit[], expectedKm?: number, standardDuration?: number): string[] {
  const out: string[] = [];
  if (draft.date) {
    const holiday = holidayName(draft.date);
    if (holiday) out.push(`Der ${draft.date.split("-").reverse().join(".")} ist ein gesetzlicher Feiertag in NRW (${holiday}). Stimmt das Datum?`);
    else if (isWeekend(draft.date)) out.push("Das Datum liegt auf einem Wochenende. Stimmt das Datum?");
  }
  if (draft.studentId && draft.date && others.some((v) => v.id !== draft.id && v.studentId === draft.studentId && v.date === draft.date)) {
    out.push("Für diese(n) Lehramtsanwärter(in) gibt es an diesem Tag schon einen Besuch.");
  }
  if (draft.startTime && draft.endTime && draft.endTime > draft.startTime) {
    const d = minutes(draft.endTime) - minutes(draft.startTime);
    if (d > 12 * 60) out.push("Der Besuch dauert mehr als 12 Stunden. Stimmen die Uhrzeiten?");
    if (d < 20) out.push("Der Besuch dauert weniger als 20 Minuten. Stimmen die Uhrzeiten?");
    if (draft.purpose === "Unterrichtsbesuch" && standardDuration && !draft.gross) {
      const warning = teachingTimeWarning(d, standardDuration);
      if (warning) out.push(warning);
    }
    if (
      draft.date &&
      others.some((v) => v.id !== draft.id && v.date === draft.date && draft.startTime! < v.endTime && draft.endTime! > v.startTime)
    ) {
      out.push("Die Zeit überschneidet sich mit einem anderen Besuch am selben Tag.");
    }
  }
  if (draft.distanceKm && draft.distanceKm > 400) {
    out.push("Die Entfernung ist ungewöhnlich groß. Stimmen die Kilometer?");
  }
  if (draft.distanceKm && expectedKm && Math.abs(draft.distanceKm - expectedKm) > Math.max(5, expectedKm * 0.25)) {
    out.push(`Die Kilometer weichen deutlich von der berechneten Strecke ab (${expectedKm} km). Stimmt das?`);
  }
  return out;
}
