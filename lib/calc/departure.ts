import type { Visit } from "@/lib/db/types";

const STEP = 5;
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export interface Departure {
  /** When to leave (HH:mm), rounded down to 5 minutes. */
  leaveAt: string;
  /** Start of the teaching visit (HH:mm). */
  teachStart: string;
  driveMin: number;
  prepMin: number;
}

/** Departure for a visit: teaching start minus drive and preparation time. Visits with gross times already carry the departure as start time. */
export function departureFor(
  v: Pick<Visit, "startTime" | "gross">,
  driveMin: number | undefined,
  defaultPrepMin: number,
): Departure | undefined {
  if (v.gross) return { leaveAt: v.startTime, teachStart: v.gross.netStart, driveMin: v.gross.driveMin, prepMin: v.gross.prepMin };
  if (driveMin === undefined || !v.startTime) return undefined;
  const leave = Math.max(0, Math.floor((toMin(v.startTime) - driveMin - defaultPrepMin) / STEP) * STEP);
  return { leaveAt: toTime(leave), teachStart: v.startTime, driveMin: Math.round(driveMin), prepMin: defaultPrepMin };
}
