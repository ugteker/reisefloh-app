import { RATES } from "./rates";
import { rowCalc, sheetDays, totals, type RowCalc, type Totals } from "./calc";
import type { Visit } from "@/lib/db/types";

export interface SheetPage {
  visits: Visit[];
  rows: RowCalc[];
  totals: Totals;
}

/** Sorted by date then start time, 18 rows per page; each page carries its own totals. */
export function paginate(visits: Visit[], perPage: number = RATES.rowsPerPage): SheetPage[] {
  const sorted = [...visits].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)).flatMap(sheetDays);
  const pages: SheetPage[] = [];
  for (let i = 0; i < sorted.length; i += perPage) {
    const chunk = sorted.slice(i, i + perPage);
    const rows = chunk.map(rowCalc);
    pages.push({ visits: chunk, rows, totals: totals(rows) });
  }
  return pages;
}
