import type { Visit } from "@/lib/db/types";
import { format } from "date-fns";

export const UPCOMING_COLLAPSED = 3;
export const UPCOMING_TODAY_CUTOFF = "18:00";

/** Unsettled visits dated today (until 18:00) or later, soonest first; today's visits stay listed as "heute" until the evening cutoff. */
export function upcomingVisits<T extends Pick<Visit, "date" | "startTime" | "settledAt"> & { endTime?: string }>(
  visits: T[],
  today = new Date(),
): T[] {
  return visits
    .filter((v) => {
      const day = format(today, "yyyy-MM-dd");
      return !v.settledAt && (v.date > day || (v.date === day && format(today, "HH:mm") < UPCOMING_TODAY_CUTOFF));
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

/** External maps link that starts navigation from the device's current position (no origin set); prefers coordinates, falls back to the address text. */
export function routeUrl(dest: Visit["destination"]): string {
  const q = dest.lat !== undefined && dest.lon !== undefined ? `${dest.lat},${dest.lon}` : `${dest.street}, ${dest.postcode} ${dest.city}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}&travelmode=driving&dir_action=navigate`;
}
