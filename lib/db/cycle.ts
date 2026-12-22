import { addDays, addMonths, format, parseISO } from "date-fns";
import { db } from "./db";
import { DEFAULT_VISITS_PER_STUDENT } from "@/lib/calc/forecast";
import { newId } from "./repositories";
import type { Address, CourseCycle, School, Student } from "./types";

export const getActiveCycle = () => db.cycles.filter((c) => c.active).first();

export const autoName = (start: string) => `Durchgang ${format(parseISO(start), "MM/yyyy")}`;

/** First-run cycle: the chosen period (default: current intake with the usual length), unless a cycle already exists. */
export async function createDefaultCycle(period?: { startDate: string; endDate: string }) {
  if ((await db.cycles.count()) > 0) return;
  const startDate = period?.startDate ?? currentIntake();
  const endDate = period?.endDate ?? intakeEnd(startDate);
  await createCycle({ name: autoName(startDate), startDate, endDate, visitsPerStudent: DEFAULT_VISITS_PER_STUDENT });
}

/** Archives any active cycle and starts a new empty one. */
export async function createCycle(input: Pick<CourseCycle, "name" | "startDate" | "endDate" | "visitsPerStudent">) {
  return db.transaction("rw", db.cycles, async () => {
    await db.cycles.toCollection().modify({ active: false });
    const cycle: CourseCycle = { id: newId(), active: true, ...input };
    await db.cycles.add(cycle);
    return cycle;
  });
}

export const updateCycle = (id: string, patch: Partial<CourseCycle>) => db.cycles.update(id, patch);

export const setActiveCycle = (id: string) =>
  db.transaction("rw", db.cycles, async () => {
    await db.cycles.toCollection().modify({ active: false });
    await db.cycles.update(id, { active: true });
  });

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** NRW Vorbereitungsdienst: intake on 1 May and 1 November, 18 months long. Returns the latest intake on or before `today`. */
export function currentIntake(today = new Date()): string {
  const y = today.getFullYear();
  const may = new Date(y, 4, 1);
  const nov = new Date(y, 10, 1);
  return iso(today >= nov ? nov : today >= may ? may : new Date(y - 1, 10, 1));
}

/** Last day of the 18-month Vorbereitungsdienst starting on `start` (ISO date). */
export const intakeEnd = (start: string) => iso(addDays(addMonths(parseISO(start), 18), -1));

/** The previous, current and next intake (1 May / 1 Nov), newest first. */
export function intakeOptions(today = new Date(), back = 1): string[] {
  const cur = currentIntake(today);
  return [6, 0, ...Array.from({ length: back }, (_, i) => -6 * (i + 1))].map((m) => iso(addMonths(parseISO(cur), m)));
}

/** Removes a cycle with its schools, students and visits; the newest remaining cycle becomes active. */
export async function deleteCycle(id: string) {
  await db.transaction("rw", [db.cycles, db.schools, db.students, db.visits, db.calendarAliases, db.invoices], async () => {
    const was = await db.cycles.get(id);
    await db.visits.where("cycleId").equals(id).delete();
    await db.invoices.where("cycleId").equals(id).delete();
    await db.calendarAliases.where("studentId").anyOf(await db.students.where("cycleId").equals(id).primaryKeys()).delete();
    await db.students.where("cycleId").equals(id).delete();
    await db.schools.where("cycleId").equals(id).delete();
    await db.cycles.delete(id);
    if (was?.active) {
      const next = (await db.cycles.toArray()).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
      if (next) await db.cycles.update(next.id, { active: true });
    }
  });
}

export const listSchools = (cycleId: string) => db.schools.where("cycleId").equals(cycleId).toArray();
export const listStudents = (cycleId: string) => db.students.where("cycleId").equals(cycleId).toArray();

export async function addSchool(cycleId: string, name: string, address: Address): Promise<School> {
  const school: School = { id: newId(), cycleId, name, address };
  await db.schools.add(school);
  return school;
}

export async function saveStudent(
  cycleId: string,
  input: { id?: string; name: string; schoolId: string },
): Promise<Student> {
  const student: Student = { id: input.id ?? newId(), cycleId, name: input.name, schoolId: input.schoolId };
  await db.students.put(student);
  return student;
}

export const countVisitsOfStudent = (studentId: string) =>
  db.visits.where("studentId").equals(studentId).count();

/** Visits keep their stored data; only the link to the student is removed. */
export async function deleteStudent(id: string) {
  await db.transaction("rw", db.students, db.visits, db.calendarAliases, async () => {
    await db.visits.where("studentId").equals(id).modify({ studentId: undefined });
    await db.calendarAliases.where("studentId").equals(id).delete();
    await db.students.delete(id);
  });
}
