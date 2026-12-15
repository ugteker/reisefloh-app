import type { Visit } from "@/lib/db/types";
import { returnFor, departureFor } from "./departure";

export type Phase = "drive" | "prep" | "visit" | "post" | "back";

export interface ProgressSegment {
  phase: Phase;
  minutes: number;
  /** 0..1, how much of the segment has passed. */
  done: number;
}

export interface VisitProgress {
  segments: ProgressSegment[];
  current: Phase;
  /** Minutes left in the current phase. */
  minutesLeft: number;
  /** Minutes until the drive home is finished. */
  totalLeft: number;
}

const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/** Where "now" sits within the whole day of a visit (drive there, preparation, visit, debrief, drive back); undefined unless the visit is today and underway. */
export function visitProgress(
  v: Pick<Visit, "date" | "startTime" | "endTime" | "gross">,
  driveMin: number | undefined,
  buffers: { prep: number; post: number },
  now: Date,
): VisitProgress | undefined {
  const dep = departureFor(v, driveMin, buffers.prep);
  const end = returnFor(v, driveMin, buffers.post);
  const netEnd = v.gross?.netEnd ?? v.endTime;
  if (!dep || !end || !netEnd) return undefined;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (v.date !== day) return undefined;

  const at = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const leave = toMin(dep.leaveAt);
  const post = v.gross?.postMin ?? buffers.post;
  const clamp = (m: number, lo: number) => Math.max(lo, m);
  const b1 = clamp(leave + dep.driveMin, leave);
  const b2 = clamp(toMin(dep.teachStart), b1);
  const b3 = clamp(toMin(netEnd), b2);
  const b4 = clamp(b3 + post, b3);
  const b5 = clamp(toMin(end), b4);
  if (at < leave || at >= b5) return undefined;

  const bounds = [leave, b1, b2, b3, b4, b5];
  const phases: Phase[] = ["drive", "prep", "visit", "post", "back"];
  const segments: ProgressSegment[] = [];
  let current: Phase = "drive";
  let minutesLeft = 0;
  phases.forEach((phase, i) => {
    const minutes = bounds[i + 1] - bounds[i];
    if (minutes <= 0) return;
    const done = Math.min(1, Math.max(0, (at - bounds[i]) / minutes));
    segments.push({ phase, minutes, done });
    if (at >= bounds[i] && at < bounds[i + 1]) {
      current = phase;
      minutesLeft = Math.ceil(bounds[i + 1] - at);
    }
  });
  return { segments, current, minutesLeft, totalLeft: Math.ceil(b5 - at) };
}
