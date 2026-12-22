"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, BadgeCheck, Ban, CalendarDays, CalendarRange, Check, ChevronRight, Eye, FileSpreadsheet, Inbox, Info, LockKeyhole, MapPin, Plus, Printer, Receipt, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet } from "@/components/sheet/Sheet";
import { StepBank } from "@/components/wizard/StepBank";
import { DeadlineBanner } from "@/components/cycle/DeadlineBanner";
import { db } from "@/lib/db/db";
import { getProfile } from "@/lib/db/profile";
import { assignVisits, availableForInvoice, completeInvoice, createInvoice, deleteInvoice, invoiceTitle, reopenInvoice } from "@/lib/db/invoices";
import { namedVisits } from "@/lib/db/invoiceMigration";
import { setExcluded, todayISO } from "@/lib/db/visits";
import type { Invoice, Visit } from "@/lib/db/types";
import { paginate } from "@/lib/calc/paginate";
import { rowCalc, totals } from "@/lib/calc/calc";
import { exportXlsx } from "@/lib/export/fillTemplate";
import { addressKey } from "@/lib/distance/distance";
import { isBankComplete } from "@/lib/validation/schemas";
import { dateDE, money } from "@/lib/format";
import { cn } from "@/lib/utils";

const SHEET_PX = (277 * 96) / 25.4 + 12;

function FitSheet({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setZoom(Math.min(1, e.contentRect.width / SHEET_PX)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} className="min-w-0 overflow-x-auto print:overflow-visible"><div className="sheet-fit" style={{ zoom }}>{children}</div></div>;
}

function periodOf(visits: Visit[]) {
  const dates = visits.flatMap((v) => [v.date, v.endDate ?? v.date]).sort();
  return dates.length ? `${dateDE(dates[0])} – ${dateDE(dates.at(-1)!)}` : "Noch keine Besuche";
}

export default function AbrechnungPage() {
  return <Suspense fallback={<p>Lädt …</p>}><InvoiceWorkspace /></Suspense>;
}

function InvoiceWorkspace() {
  const router = useRouter();
  const params = useSearchParams();
  const data = useLiveQuery(async () => ({
    cycles: (await db.cycles.toArray()).sort((a, b) => b.startDate.localeCompare(a.startDate)),
    invoices: await db.invoices.toArray(),
    visits: await db.visits.toArray(),
    profile: await getProfile(),
    students: await db.students.toArray(),
    places: [...await db.schools.toArray(), ...await db.startLocations.toArray()],
  }), []);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<"complete" | "reopen" | "delete">();
  const [bankAsk, setBankAsk] = useState<"print" | "xlsx">();

  if (!data) return <div className="h-40 animate-pulse rounded-lg bg-muted" aria-label="Lädt" />;
  const requested = data.invoices.find((i) => i.id === params.get("invoice"));
  const cycle = data.cycles.find((c) => c.id === requested?.cycleId)
    ?? data.cycles.find((c) => c.id === params.get("cycle"))
    ?? data.cycles.find((c) => c.active) ?? data.cycles[0];
  if (!cycle) return (
    <div className="grid justify-items-start gap-3 rounded-lg border border-dashed p-6">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><Receipt aria-hidden />Noch nichts abzurechnen</h1>
      <p className="text-sm text-muted-foreground">Legen Sie zuerst einen Durchgang und Besuche an.</p>
      <Button nativeButton={false} render={<Link href="/zyklus" />}>Zum Durchgang</Button>
    </div>
  );
  const invoices = data.invoices.filter((i) => i.cycleId === cycle.id).sort((a, b) => b.number - a.number);
  const unassignedView = params.get("view") === "unassigned" || invoices.length === 0;
  const invoice = unassignedView ? undefined : requested ?? invoices.find((i) => !i.completedAt) ?? invoices[0];
  const cycleVisits = data.visits.filter((v) => v.cycleId === cycle.id);
  const available = cycleVisits.filter((v) => availableForInvoice(v)).sort((a, b) => a.date.localeCompare(b.date));
  const excluded = cycleVisits.filter((v) => v.excluded && !v.invoiceId);
  const visitsOf = (item: Invoice) => item.snapshot?.visits ?? namedVisits(cycleVisits.filter((v) => v.invoiceId === item.id), data.places);
  const selected = invoice ? visitsOf(invoice).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)) : [];
  const pages = invoice?.snapshot?.pages ?? paginate(selected);
  const sum = pages.reduce((a, p) => a + p.totals.payout, 0);
  const km = pages.reduce((a, p) => a + p.totals.carKm + p.totals.twoWheelerKm, 0);
  const missing = selected.filter((v) => !v.distanceKm);
  const names = invoice?.snapshot?.names ?? Object.fromEntries(data.students.map((s) => [s.id, s.name]));
  const profile = invoice?.snapshot?.profile ?? data.profile;
  const printDate = invoice?.snapshot?.printDate ?? todayISO();
  const completed = !!invoice?.completedAt;
  const detailOnMobile = !!params.get("invoice") || params.get("view") === "unassigned";
  const url = (item?: Invoice) => item ? `/abrechnung?invoice=${encodeURIComponent(item.id)}` : `/abrechnung?cycle=${encodeURIComponent(cycle.id)}&view=unassigned`;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Aktion fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  function navigate(href: string) {
    setPreview(false);
    router.push(href);
  }

  async function newInvoice() {
    await run(async () => {
      const created = await createInvoice(cycle!.id);
      navigate(url(created));
    });
  }

  async function output(kind: "print" | "xlsx", skipBank = false) {
    if (!profile || !invoice) return;
    if (!completed && !skipBank && !isBankComplete(profile)) { setBankAsk(kind); return; }
    if (kind === "print") {
      window.print();
      return;
    }
    await run(async () => {
      const currentProfile = completed ? profile : await getProfile();
      const base = `${invoiceTitle(invoice)}_${cycle!.name}`.replace(/[^\p{L}\p{N}_-]+/gu, "_");
      const file = await exportXlsx(currentProfile ?? profile, pages, base, undefined, printDate);
      const blobUrl = URL.createObjectURL(file.blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(blobUrl);
    });
  }

  function departure(v: Visit) {
    const place = data!.places.find((p) => v.departure.street && addressKey(p.address) === addressKey(v.departure));
    return v.departure.label || place?.name || v.departure.street || "Startort unbekannt";
  }

  function visitRow(v: Visit, mode: "invoice" | "available" | "unassigned" | "excluded") {
    const checked = mode === "invoice";
    return (
      <li key={v.id} className="flex items-start gap-3 border-b px-1 py-3.5 last:border-0 sm:items-center" data-invoice-visit={v.id}>
        {(mode === "invoice" || mode === "available") && !completed && (
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary sm:mt-0" disabled={busy}
            aria-label={`${dateDE(v.date)} ${names[v.studentId ?? ""] ?? v.purpose} ${mode === "invoice" ? "in dieser Abrechnung" : "auswählen"}`}
            checked={checked} onChange={() => run(() => assignVisits(invoice!.id, [v.id], mode === "available"))} />
        )}
        <div className="grid min-w-0 flex-1 gap-1 text-sm sm:grid-cols-[7rem_minmax(0,1fr)] sm:items-center sm:gap-3">
          <span className="flex items-center gap-1.5 text-xs tabular-nums"><CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />{dateDE(v.date)}{v.endDate && ` – ${dateDE(v.endDate)}`}</span>
          <div className="min-w-0">
            <Link className="font-medium hover:underline" href={`/besuche/${encodeURIComponent(v.id)}`}>{names[v.studentId ?? ""] ?? v.purpose}</Link>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground" title={`${v.departure.street}, ${v.departure.postcode} ${v.departure.city}`}>
              <MapPin className="size-3 shrink-0" aria-hidden /><span className="truncate">Ab {departure(v)}</span><span className="shrink-0">· {v.distanceKm ?? "?"} km</span>
            </p>
          </div>
        </div>
        <span className="whitespace-nowrap text-sm font-medium tabular-nums">{money(totals([rowCalc(v)]).payout)} €</span>
        {(mode === "available" || mode === "unassigned") && (
          <Button size="icon-sm" variant="ghost" title="Diesen Besuch grundsätzlich nicht abrechnen" aria-label={`Besuch vom ${dateDE(v.date)} nicht abrechnen`} disabled={busy}
            onClick={() => run(() => setExcluded([v.id], true))}><Ban className="size-4 text-muted-foreground" aria-hidden /></Button>
        )}
        {mode === "excluded" && <Button size="icon-sm" variant="ghost" title="Wieder abrechenbar machen" aria-label={`Besuch vom ${dateDE(v.date)} wieder abrechenbar machen`} disabled={busy} onClick={() => run(() => setExcluded([v.id], false))}><RotateCcw className="size-4" aria-hidden /></Button>}
      </li>
    );
  }

  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid gap-4 print:hidden sm:flex sm:items-center sm:justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Receipt className="size-6" aria-hidden />Abrechnung</h1>
        <Select items={data.cycles.map((c) => ({ value: c.id, label: c.name }))} value={cycle.id}
          onValueChange={(v) => navigate(`/abrechnung?cycle=${encodeURIComponent(v as string)}`)}>
          <SelectTrigger aria-label="Durchgang" className="w-full sm:w-64"><CalendarRange className="size-4 text-muted-foreground" aria-hidden /><SelectValue /></SelectTrigger>
          <SelectContent>{data.cycles.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="print:hidden"><DeadlineBanner cycleId={cycle.id} /></div>
      {!invoices.length ? (
        <section className="grid justify-items-center gap-5 rounded-xl border bg-card px-6 py-14 text-center print:hidden sm:py-20" aria-label="Erste Abrechnung">
          <span className="grid size-14 place-items-center rounded-xl bg-primary/5 text-primary"><Receipt className="size-7" aria-hidden /></span>
          <div className="grid max-w-md gap-3">
            <h2 className="text-2xl font-semibold">Ihre erste Abrechnung</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{available.length
              ? `${available.length} ${available.length === 1 ? "durchgeführter Besuch ist bereit" : "durchgeführte Besuche sind bereit"}. Erstellen Sie einen Entwurf und wählen Sie die Besuche aus, die Sie abrechnen möchten.`
              : "Erstellen Sie Ihren ersten Entwurf. Durchgeführte Besuche können Sie anschließend direkt zuordnen."}</p>
          </div>
          <Button size="lg" disabled={busy} onClick={() => newInvoice()}><Plus className="size-4" aria-hidden />Abrechnung erstellen</Button>
          <p className="text-xs text-muted-foreground">Es werden noch keine Besuche automatisch zugeordnet.</p>
        </section>
      ) : (
      <div className="min-w-0 overflow-hidden rounded-xl border bg-card print:hidden lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Abrechnungen" className={cn("border-r bg-muted/15 p-4", detailOnMobile && "hidden lg:block")}>
          <div className="mb-6 grid gap-4">
            <h2 className="text-sm font-semibold">Meine Abrechnungen</h2>
            <Button className="w-full justify-start" disabled={busy} onClick={() => newInvoice()}><Plus className="size-4" aria-hidden />Neue Abrechnung</Button>
          </div>
          {(["draft", "completed"] as const).map((group) => {
            const items = invoices.filter((i) => group === "draft" ? !i.completedAt : !!i.completedAt);
            return (
              <section key={group} className="mb-6">
                <h3 className="mb-2 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{group === "draft" ? "Entwürfe" : "Abgerechnet"} <span className="ml-1">{items.length}</span></h3>
                {!items.length && <p className="px-2 py-2 text-xs text-muted-foreground">{group === "draft" ? "Noch kein Entwurf." : "Noch keine Abrechnung abgeschlossen."}</p>}
                {items.map((item) => {
                  const rows = visitsOf(item);
                  const itemPages = item.snapshot?.pages ?? paginate(rows);
                  return (
                    <Link key={item.id} href={url(item)} onClick={() => setPreview(false)}
                      aria-current={invoice?.id === item.id ? "page" : undefined}
                      className={cn("mb-2 block rounded-lg border border-transparent p-3 hover:bg-muted/50", invoice?.id === item.id && "border-primary/20 bg-primary/5")}>
                      <span className="flex items-center justify-between gap-2 text-sm font-semibold">{invoiceTitle(item)}{item.completedAt ? <Check className="size-4 text-success" aria-hidden /> : <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{periodOf(rows)}</span>
                      <span className="mt-3 flex justify-between gap-2 text-xs"><span className="text-muted-foreground">{rows.length} Besuche</span><strong className="tabular-nums">{money(itemPages.reduce((a, p) => a + p.totals.payout, 0))} €</strong></span>
                    </Link>
                  );
                })}
              </section>
            );
          })}
          <Link href={url()} className={cn("flex items-center gap-2 border-t px-2 pt-5 text-sm font-medium hover:text-primary", unassignedView && "text-primary")}>
            <Inbox className="size-4 shrink-0" aria-hidden /><span>Noch nicht zugeordnet</span><Badge variant="secondary" className="ml-auto">{available.length}</Badge>
          </Link>
          <p className="px-2 pt-2 text-xs leading-relaxed text-muted-foreground">Durchgeführte Besuche ohne Abrechnung.</p>
        </aside>
        <section className={cn("min-w-0 p-4 sm:p-6", !detailOnMobile && "hidden lg:block")}>
          <Button variant="ghost" size="sm" className="mb-4 -ml-2 lg:hidden" onClick={() => navigate(`/abrechnung?cycle=${encodeURIComponent(cycle.id)}`)}><ArrowLeft className="size-4" aria-hidden />Alle Abrechnungen</Button>
          {invoice ? (
            <>
              <div className="mb-5 text-xs text-muted-foreground">{cycle.name} / {invoiceTitle(invoice)}</div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">{invoiceTitle(invoice)}</h2>
                <Badge variant="outline" className={completed ? "border-success/30 text-success" : "border-primary/20 text-primary"}>{completed ? <><BadgeCheck className="size-3.5" aria-hidden />Abgerechnet</> : "Entwurf"}</Badge>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{periodOf(selected)}</p>
              {invoice.legacy && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Aus bisherigen Einzelmarkierungen übernommen, nach Abrechnungsdatum gruppiert. Die ursprüngliche Zusammenstellung ist nicht bekannt.</p>}
              <div className="my-6 flex flex-wrap items-end justify-between gap-4 border-b pb-6">
                <div>
                  <p className="text-xs text-muted-foreground">Auszahlungsbetrag</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">{money(sum)} <span className="text-xl font-normal text-muted-foreground">€</span></p>
                  <p className="mt-2 text-xs text-muted-foreground">{selected.length} Besuche · {km} km · {pages.length} {pages.length === 1 ? "Blattseite" : "Blattseiten"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={!selected.length || busy || missing.length > 0} onClick={() => output("xlsx")}><FileSpreadsheet className="size-4" aria-hidden />Excel</Button>
                  <Button size="sm" variant="outline" disabled={!selected.length || busy || missing.length > 0} onClick={() => { setPreview(true); }}><Eye className="size-4" aria-hidden />Vorschau</Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Besuche in dieser Abrechnung</h3>
                {!completed && selected.length > 0 && <Button size="xs" variant="ghost" disabled={busy} onClick={() => run(() => assignVisits(invoice.id, selected.map((v) => v.id), false))}>Alle abwählen</Button>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{completed ? `Abgerechnet am ${dateDE(invoice.completedAt!)}. Gespeicherter Stand, schreibgeschützt.` : "Abwählen entfernt nur die Zuordnung. Der Besuch bleibt erhalten."}</p>
              {selected.length ? <ul className="mt-3" aria-label="Besuche dieser Abrechnung">{selected.map((v) => visitRow(v, "invoice"))}</ul> : <p className="my-8 text-sm text-muted-foreground">Dieser Entwurf ist noch leer. Fügen Sie Besuche hinzu.</p>}
              {missing.length > 0 && <Alert variant="destructive" className="mt-4"><TriangleAlert aria-hidden /><AlertTitle>Kilometer fehlen</AlertTitle><AlertDescription>Bitte die betroffenen Besuche ergänzen. Export und Abschluss sind bis dahin gesperrt.</AlertDescription></Alert>}
              {!completed && (
                <details key={invoice.id} open className="mt-5 rounded-lg border border-primary/20 p-4">
                  <summary className="cursor-pointer text-sm font-medium">Besuche hinzufügen ({available.length})</summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Anklicken ordnet den Besuch direkt diesem Entwurf zu. Besuche anderer Abrechnungen werden nicht angeboten.</p>
                  {available.length ? <ul className="mt-2" aria-label="Besuche hinzufügen">{available.map((v) => visitRow(v, "available"))}</ul> : <p className="mt-4 text-sm text-muted-foreground">Keine weiteren durchgeführten Besuche verfügbar.</p>}
                </details>
              )}
              <div className="mt-6 grid gap-3 border-t pt-5">
                {completed ? (
                  <div className="flex flex-wrap items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" aria-hidden />Abrechnung und Exportdaten gespeichert</span><Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirm("reopen")}><RotateCcw className="size-4" aria-hidden />Wieder öffnen</Button></div>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">Exportieren schließt die Abrechnung nicht ab. Markieren Sie die gesamte Abrechnung nach dem Einreichen.</p>
                    <div className="flex flex-wrap justify-between gap-3"><Button size="sm" variant="ghost" disabled={busy} className="text-muted-foreground" onClick={() => setConfirm("delete")}><Trash2 className="size-4" aria-hidden />Entwurf löschen</Button><Button disabled={busy || !selected.length || !!missing.length} onClick={() => setConfirm("complete")}><Check className="size-4" aria-hidden />Als abgerechnet markieren</Button></div>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <Inbox className="mb-3 size-6 text-primary" aria-hidden />
              <h2 className="text-xl font-semibold">Noch nicht zugeordnet</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Diese Besuche gehören noch zu keiner Abrechnung. Öffnen Sie einen Entwurf oder erstellen Sie über „Neue Abrechnung“ einen neuen. Dort wählen Sie die Besuche aus.</p>
              <div className="mt-5 border-b pb-3">
                <span className="text-sm font-medium">{available.length} Besuche verfügbar</span>
              </div>
              <ul aria-label="Verfügbare Besuche">{available.map((v) => visitRow(v, "unassigned"))}</ul>
              {!available.length && <p className="py-8 text-sm text-muted-foreground">Aktuell keine durchgeführten Besuche ohne Abrechnung.</p>}
              {!!excluded.length && <details className="mt-8 border-t pt-4"><summary className="cursor-pointer text-sm text-muted-foreground">Nicht abrechnen ({excluded.length})</summary><ul className="mt-2">{excluded.map((v) => visitRow(v, "excluded"))}</ul></details>}
            </>
          )}
        </section>
      </div>
      )}
      {invoice && profile && pages.length > 0 && (
        <section className={cn("min-w-0", !preview && "hidden print:block")} aria-label="Druckvorschau">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <h2 className="text-lg font-medium">Druckvorschau · {invoiceTitle(invoice)}</h2>
            <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setPreview(false)}>Schließen</Button><Button disabled={busy || !!missing.length} onClick={() => output("print")}><Printer className="size-4" aria-hidden />Drucken</Button></div>
          </div>
          {preview ? <FitSheet><Sheet profile={profile} pages={pages} printDate={printDate} /></FitSheet> : <Sheet profile={profile} pages={pages} printDate={printDate} />}
        </section>
      )}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground print:hidden"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />Für Coaching-, Ausbildungs- und Praxissemester-Veranstaltungen separate Abrechnungen einreichen. Dienstreisegenehmigungen beifügen, ausdrucken und unterschreiben.</p>
      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "complete" ? "Abrechnung als abgerechnet markieren?" : confirm === "reopen" ? "Abrechnung wieder öffnen?" : "Entwurf löschen?"}</DialogTitle>
            <DialogDescription>{confirm === "complete" ? `${selected.length} Besuche werden über diese Abrechnung als abgerechnet markiert. Angaben, Beträge und persönliche Daten werden für spätere Exporte gespeichert.` : confirm === "reopen" ? "Die Abrechnung wird wieder ein Entwurf. Die Besuche bleiben zugeordnet, gelten aber nicht mehr als abgerechnet. Der gespeicherte Exportstand wird verworfen." : "Die Besuche bleiben erhalten und stehen anschließend wieder ohne Zuordnung zur Verfügung."}</DialogDescription>
          </DialogHeader>
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirm(undefined)}>Abbrechen</Button>
            <Button disabled={busy} onClick={() => run(async () => {
              if (!invoice) return;
              if (confirm === "complete") await completeInvoice(invoice.id);
              else if (confirm === "reopen") await reopenInvoice(invoice.id);
              else { await deleteInvoice(invoice.id); navigate(url()); }
              setConfirm(undefined);
            })}>{confirm === "complete" ? "Als abgerechnet markieren" : confirm === "reopen" ? "Wieder öffnen" : "Entwurf löschen"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!bankAsk} onOpenChange={(open) => !open && setBankAsk(undefined)}>
        <DialogContent className="print:hidden">
          <DialogHeader><DialogTitle>Bankverbindung ergänzen</DialogTitle><DialogDescription>Für die Abrechnung wird Ihre Bankverbindung benötigt. Sie wird nur in diesem Browser gespeichert.</DialogDescription></DialogHeader>
          {data.profile && bankAsk && <StepBank profile={data.profile} onDone={() => { const kind = bankAsk; setBankAsk(undefined); setTimeout(() => output(kind, true), 150); }} submitLabel="Speichern und fortfahren" />}
          <DialogFooter><Button variant="outline" onClick={() => { const kind = bankAsk!; setBankAsk(undefined); setTimeout(() => output(kind, true), 150); }}>Ohne Bankverbindung fortfahren</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
