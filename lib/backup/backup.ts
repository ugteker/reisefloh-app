import { z } from "zod";
import { db } from "@/lib/db/db";
import { migrateLegacyInvoices } from "@/lib/db/invoiceMigration";

const TABLES = ["profile", "startLocations", "cycles", "schools", "students", "visits", "routeCache", "calendarAliases", "invoices"] as const;
const rec = z.object({}).passthrough();

const backupSchema = z.object({
  app: z.literal("sheet-filler"),
  version: z.literal(1),
  profile: z.array(rec.extend({ id: z.literal("profile") })).optional(),
  startLocations: z.array(rec.extend({ id: z.string() })).optional(),
  cycles: z.array(rec.extend({ id: z.string() })).optional(),
  schools: z.array(rec.extend({ id: z.string() })).optional(),
  students: z.array(rec.extend({ id: z.string() })).optional(),
  visits: z.array(rec.extend({ id: z.string() })).optional(),
  routeCache: z.array(rec.extend({ key: z.string() })).optional(),
  calendarAliases: z.array(rec.extend({ key: z.string() })).optional(),
  invoices: z.array(rec.extend({ id: z.string(), cycleId: z.string(), number: z.number(), createdAt: z.string() })).optional(),
});

/** How much a backup contains; import only replaces the tables present in the file. */
export type ExportDepth = "all" | "master" | "settings";

export const EXPORT_DEPTHS: Record<ExportDepth, { label: string; hint: string; tables: readonly (typeof TABLES)[number][] }> = {
  all: { label: "Alles", hint: "Einstellungen, Durchgänge, LAA, Besuche, Abrechnungen und Entfernungen", tables: TABLES },
  master: { label: "Ohne Besuche", hint: "Einstellungen, Durchgänge und LAA, aber keine Besuche", tables: ["profile", "startLocations", "cycles", "schools", "students", "calendarAliases"] },
  settings: { label: "Nur Einstellungen", hint: "Persönliche Daten, Bankverbindung, Startorte und Schulen", tables: ["profile", "startLocations", "schools"] },
};

export async function exportAll(depth: ExportDepth = "all"): Promise<string> {
  const out: Record<string, unknown> = { app: "sheet-filler", version: 1 };
  for (const t of EXPORT_DEPTHS[depth].tables) out[t] = await db[t].toArray();
  return JSON.stringify(out, null, 2);
}

export async function importAll(json: string): Promise<void> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Die Datei konnte nicht gelesen werden.");
  }
  const r = backupSchema.safeParse(data);
  if (!r.success) throw new Error("Das ist keine gültige Sicherungsdatei.");
  await db.transaction("rw", TABLES.map((t) => db[t]), async (tx) => {
    for (const t of TABLES) {
      const rows = r.data[t];
      if (!rows) continue;
      await db[t].clear();
      await (db[t] as import("dexie").Table).bulkPut(rows as unknown[]);
    }
    if (r.data.visits && !r.data.invoices) {
      await db.invoices.clear();
      await migrateLegacyInvoices(tx);
    }
  });
}

export async function deleteAll(): Promise<void> {
  await db.transaction("rw", TABLES.map((t) => db[t]), async () => {
    for (const t of TABLES) await db[t].clear();
  });
}

/** Back to a fresh install: all data plus the locally stored preferences. */
export async function resetToVanilla(): Promise<void> {
  await deleteAll();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("rka-") || key.startsWith("calendar-import-")) localStorage.removeItem(key);
  }
}
