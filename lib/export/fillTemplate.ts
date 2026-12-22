import JSZip from "jszip";
import type { SheetPage } from "@/lib/calc/paginate";
import { addressLines } from "@/lib/format";
import type { Address, TeacherProfile } from "@/lib/db/types";

const FIRST_ROW = 16;
const TEMPLATE_PERSONAL_DATA = ["Öykü Teker", "Burgstr. 140", "45289", "Essen"];

type Value = string | number | null;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const serial = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5 + 25569;
const dayFraction = (hhmm: string) => (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)) / 1440;
const cityLine = (a: Address) => `${a.postcode} ${a.city}`;

/** Replaces the content of an existing cell, keeping its style. */
function setCell(xml: string, ref: string, value: Value): string {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  if (!re.test(xml)) throw new Error(`Zelle ${ref} fehlt in der Vorlage`);
  return xml.replace(re, (_m, attrs: string) => {
    const a = attrs.replace(/ t="[^"]*"/, "");
    if (value === null || value === "") return `<c r="${ref}"${a}/>`;
    if (typeof value === "number") return `<c r="${ref}"${a}><v>${value}</v></c>`;
    return `<c r="${ref}"${a} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  });
}

function setChecked(ctrlProp: string, on: boolean): string {
  const plain = ctrlProp.replace(/ checked="[^"]*"/, "");
  return on ? plain.replace(" lockText", ' checked="Checked" lockText') : plain;
}

/** Ja/Nein checkboxes also live in the VML drawing. */
function setVmlChecked(vml: string, label: "Ja" | "Nein", on: boolean): string {
  return vml.replace(/<v:shape [\s\S]*?<\/v:shape>/g, (shape) => {
    if (!shape.includes(`>${label}</font>`)) return shape;
    const plain = shape.replace(/<x:Checked>1<\/x:Checked>\s*/, "");
    return on ? plain.replace("<x:NoThreeD/>", "<x:Checked>1</x:Checked>\n   <x:NoThreeD/>") : plain;
  });
}

function fillHeader(xml: string, p: TeacherProfile): string {
  const d = p.dienststelleAddress;
  const cells: [string, Value][] = [
    ["A5", p.fullName],
    ["A6", p.homeAddress.street],
    ["A7", p.homeAddress.postcode],
    ["B7", p.homeAddress.city],
    ["B8", d ? `${d.street}, \n${cityLine(d)}` : null],
    ["F6", p.bankName],
    ["F7", p.iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim()],
    ["F8", p.bic],
    ["E5", p.accountKnown ? "x" : null],
    ["H5", p.accountKnown ? null : "x"],
  ];
  return cells.reduce((acc, [ref, v]) => setCell(acc, ref, v), xml);
}

/** Updates the cached result of a formula cell so viewers that don't recalculate (previews, phones) show the right numbers. */
function setCached(xml: string, ref: string, value: number | string): string {
  const re = new RegExp(`(<c r="${ref}")([^>]*?)>(<f[^>]*>[^<]*</f>|<f[^>]*/>)(?:<v[^>]*/>|<v[^>]*>[^<]*</v>)?</c>`);
  if (!re.test(xml)) return xml;
  return xml.replace(re, (_m, open: string, attrs: string, f: string) => {
    const a = attrs.replace(/ t="[^"]*"/, "");
    return typeof value === "number" ? `${open}${a}>${f}<v>${value}</v></c>` : `${open}${a} t="str">${f}<v xml:space="preserve">${esc(value)}</v></c>`;
  });
}

/**
 * The template's allowance formula is inconsistent (row 16 uses <=, the others <) and compares raw
 * time fractions, so 8:00 h can flip to 6 EUR through floating point noise. Compare whole minutes, like the app.
 */
function fixAllowanceFormulas(xml: string): string {
  for (let i = 0; i < 18; i++) {
    const r = FIRST_ROW + 2 * i;
    const f = `IF(M${r}=" "," ",IF(ROUND(M${r}*1440,0)&lt;=ROUND($K$10*1440,0),0,IF(ROUND(M${r}*1440,0)&lt;=ROUND($L$10*1440,0),$M$10,$N$10)))`;
    xml = xml.replace(new RegExp(`(<c r="N${r}"[^>]*>)<f[^>]*>[^<]*</f>`), (_m, c: string) => `${c}<f>${f}</f>`);
  }
  return xml;
}

function fillRows(xml: string, page: SheetPage): string {
  page.visits.forEach((v, i) => {
    const r = FIRST_ROW + 2 * i;
    const c = page.rows[i];
    const pass = v.passengers > 0;
    const cells: [string, Value][] = [
      [`A${r}`, serial(v.date)],
      [`B${r}`, v.purpose],
      [`C${r}`, addressLines(v.departure)[0]],
      [`D${r}`, addressLines(v.destination)[0]],
      [`C${r + 1}`, addressLines(v.departure)[1]],
      [`D${r + 1}`, addressLines(v.destination)[1]],
      [`E${r}`, v.passengers],
      [`F${r}`, pass ? (v.passengerKm ?? null) : null],
      [`H${r}`, c.carKm || null],
      [`I${r}`, c.twoWheelerKm || null],
      [`J${r}`, c.publicTransport || null],
      [`K${r}`, dayFraction(v.startTime)],
      [`L${r}`, dayFraction(v.endTime)],
      [`O${r}`, c.other || null],
    ];
    cells.forEach(([ref, val]) => (xml = setCell(xml, ref, val)));
    xml = setCached(xml, `G${r}`, pass && v.passengerKm ? c.passengerComp : "");
    xml = setCached(xml, `M${r}`, c.durationMin / 1440);
    xml = setCached(xml, `N${r}`, c.allowance);
  });
  const t = page.totals;
  const cached: [string, number | string][] = [
    ["G52", t.passengerComp],
    ["H52", t.carKm || ""],
    ["I52", t.twoWheelerKm || ""],
    ["J52", t.publicTransport],
    ["N52", t.allowance],
    ["O52", t.other],
    ["H53", t.carAmount],
    ["I53", t.twoWheelerAmount],
    ["N54", t.payout],
  ];
  cached.forEach(([ref, val]) => (xml = setCached(xml, ref, val)));
  // the template's first date cell holds TODAY(); blank it if the page has no visit
  return page.visits.length ? xml : setCell(xml, `A${FIRST_ROW}`, null);
}

export async function fillPage(template: ArrayBuffer, profile: TeacherProfile, page: SheetPage, printDate?: string): Promise<Blob> {
  const zip = await JSZip.loadAsync(template);
  const edit = async (path: string, fn: (s: string) => string) => zip.file(path, fn(await zip.file(path)!.async("string")));

  await edit("xl/worksheets/sheet1.xml", (s) => {
    let xml = fillRows(fixAllowanceFormulas(fillHeader(s, profile)), page);
    const dates = page.visits.map((v) => v.date).sort();
    if (dates.length) {
      xml = setCached(xml, "D7", serial(dates[0]));
      xml = setCached(xml, "D8", serial(dates.at(-1)!));
    }
    return printDate ? setCell(xml, "L8", serial(printDate)) : xml;
  });
  await edit("xl/ctrlProps/ctrlProp1.xml", (s) => setChecked(s, profile.stillTeachingAtSchool));
  await edit("xl/ctrlProps/ctrlProp2.xml", (s) => setChecked(s, !profile.stillTeachingAtSchool));
  await edit("xl/drawings/vmlDrawing1.vml", (s) =>
    setVmlChecked(setVmlChecked(s, "Ja", profile.stillTeachingAtSchool), "Nein", !profile.stillTeachingAtSchool),
  );
  // formulas (G, M, N, totals) stay live; Excel recalculates on open
  await edit("xl/workbook.xml", (s) => s.replace(/<calcPr [^>]*\/>/, '<calcPr calcId="191029" fullCalcOnLoad="1"/>'));
  // calcChain would point at the removed TODAY() formula
  zip.remove("xl/calcChain.xml");
  await edit("xl/_rels/workbook.xml.rels", (s) => s.replace(/<Relationship [^>]*calcChain[^>]*\/>/, ""));
  await edit("[Content_Types].xml", (s) => s.replace(/<Override [^>]*calcChain[^>]*\/>/, ""));
  await edit("xl/sharedStrings.xml", (s) =>
    TEMPLATE_PERSONAL_DATA.reduce((acc, t) => acc.replace(`<t>${t}</t>`, "<t></t>"), s),
  );
  await edit("docProps/core.xml", (s) => s.replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, "<cp:lastModifiedBy></cp:lastModifiedBy>"));

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });
}

/** One workbook per 18-row sheet page; several pages are bundled into a zip. */
export async function exportXlsx(profile: TeacherProfile, pages: SheetPage[], baseName: string, templateUrl = "/template/rka.xlsx", printDate?: string) {
  const res = await fetch(templateUrl);
  if (!res.ok) throw new Error("Excel-Vorlage nicht gefunden");
  const template = await res.arrayBuffer();
  const files = await Promise.all(pages.map((p) => fillPage(template, profile, p, printDate)));
  if (files.length === 1) return { name: `${baseName}.xlsx`, blob: files[0] };
  const bundle = new JSZip();
  files.forEach((f, i) => bundle.file(`${baseName}_Seite${i + 1}.xlsx`, f));
  return { name: `${baseName}.zip`, blob: await bundle.generateAsync({ type: "blob" }) };
}
