import type { SheetPage } from "@/lib/calc/paginate";

export type Id = string;

export const PURPOSES = [
  "Unterrichtsbesuch",
  "Seminarveranstaltung",
  "sonstiges Dienstgeschäft",
] as const;
export type Purpose = (typeof PURPOSES)[number];

export type Vehicle = "car" | "two-wheeler";

export interface Address {
  label?: string;
  street: string;
  postcode: string;
  city: string;
  lat?: number;
  lon?: number;
}

export interface TimeRange {
  startTime: string; // HH:mm
  endTime: string;
}

export interface TeacherProfile {
  id: "profile";
  fullName: string;
  homeAddress: Address;
  dienststelleAddress?: Address;
  stillTeachingAtSchool: boolean;
  bankName: string;
  iban: string;
  bic: string;
  accountKnown: boolean;
  defaultStartLocationId?: Id;
  /** Minutes per purpose; pre-fills the end time once the start is set. */
  defaultDurations?: Partial<Record<Purpose, number>>;
  /** Legacy (before defaultDurations); only read to derive a duration. */
  defaultTimes?: Partial<Record<Purpose, TimeRange>>;
  setupComplete: boolean;
}

export type StartKind = "home" | "zfsl" | "own-school" | "custom";

export interface StartLocation {
  id: Id;
  name: string;
  kind: StartKind;
  address: Address;
}

export interface CourseCycle {
  id: Id;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  active: boolean;
  /** Planned visits per student in this cycle; DEFAULT_VISITS_PER_STUDENT when unset. */
  visitsPerStudent?: number;
}

export interface School {
  id: Id;
  cycleId: Id;
  name: string;
  address: Address;
}

export interface Student {
  id: Id;
  cycleId: Id;
  name: string;
  schoolId: Id;
}

/** Remembered calendar name (normalized) that belongs to a student. */
export interface CalendarAlias {
  key: string;
  studentId: Id;
}

export interface Visit {
  id: Id;
  cycleId: Id;
  studentId?: Id;
  date: string; // YYYY-MM-DD
  /** Last day of a multi-day sonstiges Dienstgeschäft; `endTime` then belongs to this day. */
  endDate?: string;
  purpose: Purpose;
  departure: Address;
  departureStartLocationId?: Id;
  destination: Address;
  startTime: string;
  endTime: string;
  vehicle: Vehicle;
  distanceKm?: number; // round trip
  distanceSource: "computed" | "manual";
  passengers: number;
  passengerKm?: number;
  publicTransportCost?: number;
  otherCost?: number;
  /** One owning invoice; settledAt mirrors its completion date for forecasts/deadlines. */
  invoiceId?: Id;
  /** ISO date the visit was handed in for reimbursement; settled visits are not claimed again. */
  settledAt?: string;
  /** ISO date the user marked the visit as already settled elsewhere; such visits are left out of the sheet, like settled ones. */
  paidAt?: string;
  /** The user takes this visit out of every reimbursement; like paidAt it is left out of the sheet and the deadlines. */
  excluded?: boolean;
  /** Source-scoped event identity used to prevent importing the same calendar event twice. */
  calendarSourceEventKey?: string;
  /** Set when the times were extended from teaching time to departure/return; keeps the calculation from running twice and explains the times. */
  gross?: GrossBreakdown;
}

export interface Invoice {
  id: Id;
  cycleId: Id;
  number: number;
  createdAt: string;
  completedAt?: string;
  /** Old per-visit flags cannot reconstruct the original invoice boundaries. */
  legacy?: boolean;
  snapshot?: {
    profile?: TeacherProfile;
    visits: Visit[];
    pages: SheetPage[];
    names: Record<string, string>;
    printDate: string;
  };
}

export interface GrossBreakdown {
  netStart: string;
  netEnd: string;
  driveMin: number; // one way
  prepMin: number;
  postMin: number;
}

export interface RouteCacheEntry {
  key: string; // `${fromKey}|${toKey}`
  oneWayKm: number;
  /** driving time in minutes; filled when first needed (calendar import) */
  oneWayMin?: number;
  /** road geometry as [lat, lon] points; loaded on demand for the map */
  line?: [number, number][];
  fetchedAt: string;
}
