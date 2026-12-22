import Dexie, { type EntityTable } from "dexie";
import type {
  CalendarAlias,
  CourseCycle,
  Invoice,
  RouteCacheEntry,
  School,
  StartLocation,
  Student,
  TeacherProfile,
  Visit,
} from "./types";
import { migrateLegacyInvoices } from "./invoiceMigration";

export class SheetDB extends Dexie {
  profile!: EntityTable<TeacherProfile, "id">;
  startLocations!: EntityTable<StartLocation, "id">;
  cycles!: EntityTable<CourseCycle, "id">;
  schools!: EntityTable<School, "id">;
  students!: EntityTable<Student, "id">;
  visits!: EntityTable<Visit, "id">;
  routeCache!: EntityTable<RouteCacheEntry, "key">;
  calendarAliases!: EntityTable<CalendarAlias, "key">;
  invoices!: EntityTable<Invoice, "id">;

  constructor(name = "sheet-filler") {
    super(name);
    this.version(1).stores({
      profile: "id",
      startLocations: "id",
      cycles: "id, active",
      schools: "id, cycleId",
      students: "id, cycleId, schoolId",
      visits: "id, cycleId, studentId, date",
      routeCache: "key",
    });
    this.version(2).stores({ calendarAliases: "key, studentId" });
    this.version(3).stores({ invoices: "id, cycleId", visits: "id, cycleId, studentId, date, invoiceId" })
      .upgrade(migrateLegacyInvoices);
  }
}

export const db = new SheetDB();
