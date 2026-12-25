"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, ArrowRight, BadgeCheck, Ban, CalendarDays, CalendarRange, ChevronDown, ChevronRight, CircleCheck, Clock, FileCheck2, FileOutput, FileSpreadsheet, Inbox, Info, ListChecks, LockKeyhole, MapPin, MoreHorizontal, Plus, Printer, Receipt, RotateCcw, Send, Trash2, TriangleAlert, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet } from "@/components/sheet/Sheet";
import { StepBank } from "@/components/wizard/StepBank";
import { DeadlineBanner } from "@/components/cycle/DeadlineBanner";
import { GrossTimesButton } from "@/components/cycle/GrossTimesButton";
import { VisitDuration } from "@/components/visits/VisitDuration";
import { GrossDuration } from "@/components/visits/GrossDuration";
import { db } from "@/lib/db/db";
import { setActiveCycle } from "@/lib/db/cycle";
import { getProfile } from "@/lib/db/profile";
import { assignVisits, availableForInvoice, completeInvoice, createInvoice, deleteInvoice, invoicePaidAt, invoiceTitle, reopenInvoice, setInvoicePaid } from "@/lib/db/invoices";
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
  const [confirm, setConfirm] = useState<"complete" | "reopen" | "delete" | "paid" | "unpaid">();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [visitActionsId, setVisitActionsId] = useState<string>();
  const [invoiceDrawerOpen, setInvoiceDrawerOpen] = useState(false);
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
  const invoices = data.invoices.filter((i) => i.cycleId === cycle.id).sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || b.number - a.number);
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
  const missingGross = selected.filter((v) => v.purpose === "Unterrichtsbesuch" && !v.gross);
  const amounts = invoices.filter((item) => item.completedAt).reduce((result, item) => {
    const rows = visitsOf(item);
    const total = (item.snapshot?.pages ?? paginate(rows)).reduce((sum, page) => sum + Math.round(page.totals.payout * 100), 0);
    const paidIds = new Set(cycleVisits.filter((v) => v.invoiceId === item.id && v.paidAt).map((v) => v.id));
    const paid = invoicePaidAt(item, cycleVisits) ? total : Math.round(totals(rows.filter((v) => paidIds.has(v.id)).map(rowCalc)).payout * 100);
    return { submitted: result.submitted + total - paid, paid: result.paid + paid };
  }, { submitted: 0, paid: 0 });
  const inInvoiceTotal = invoices.filter((item) => !item.completedAt).reduce((sum, item) => {
    const rows = cycleVisits.filter((visit) => visit.invoiceId === item.id);
    return sum + Math.round(totals(rows.map(rowCalc)).payout * 100);
  }, 0);
  const openVisits = cycleVisits.filter((v) => !v.settledAt && !v.paidAt && !v.excluded);
  const openTotal = totals(openVisits.map(rowCalc)).payout;
  const missingOpenDistance = openVisits.some((v) => !v.distanceKm);
  const names = invoice?.snapshot?.names ?? Object.fromEntries(data.students.map((s) => [s.id, s.name]));
  const profile = invoice?.snapshot?.profile ?? data.profile;
  const printDate = invoice?.snapshot?.printDate ?? todayISO();
  const completed = !!invoice?.completedAt;
  const paidAt = invoice ? invoicePaidAt(invoice, cycleVisits) : undefined;
  const invoiceStatus = paidAt ? "Abgerechnet" : completed ? "Abgegeben" : "Entwurf";
  const url = (item?: Invoice) => item ? `/abrechnung?invoice=${encodeURIComponent(item.id)}` : `/abrechnung?cycle=${encodeURIComponent(cycle.id)}&view=unassigned`;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Aktion fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  function navigate(href: string) {
    setPreview(false);
    setActionsOpen(false);
    setInvoiceDrawerOpen(false);
    router.push(href);
  }

  function openPreview() {
    setActionsOpen(false);
    setPreview(true);
    window.scrollTo({ top: 0 });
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
    const selectable = (mode === "invoice" || mode === "available") && !completed;
    const visitName = names[v.studentId ?? ""] ?? v.purpose;
    const content = (
      <>
        <span className="grid min-w-0 flex-1 gap-1 text-sm sm:grid-cols-[7rem_minmax(0,1fr)] sm:items-center sm:gap-3">
          <span className="flex items-center gap-1.5 text-xs tabular-nums"><CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />{dateDE(v.date)}{v.endDate && ` – ${dateDE(v.endDate)}`}</span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium">{visitName}</span>
              {mode === "invoice" && <Badge variant="secondary">{cycleVisits.find((visit) => visit.id === v.id)?.paidAt ? "Abgerechnet" : completed ? "Abgegeben" : "In Abrechnung"}</Badge>}
              {(mode === "invoice" || mode === "available") && v.purpose === "Unterrichtsbesuch" && !v.gross && <Badge variant="outline" className="gap-1 border-warning/40 bg-warning/10 text-warning"><TriangleAlert className="size-3" aria-hidden />Brutto-Zeit fehlt</Badge>}
            </span>
            <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground" title={`${v.departure.street}, ${v.departure.postcode} ${v.departure.city}`}>
              <MapPin className="size-3 shrink-0" aria-hidden /><span className="truncate">Ab {departure(v)}</span><span className="shrink-0">· {v.distanceKm ?? "?"} km</span>
            </span>
            {!v.gross && <span className="mt-0.5 block text-xs text-muted-foreground"><VisitDuration visit={v} /></span>}
          </span>
        </span>
        <span className="whitespace-nowrap text-sm font-medium tabular-nums">{money(totals([rowCalc(v)]).payout)} €</span>
      </>
    );
    function showVisit() {
      setVisitActionsId(undefined);
      if (busy) return;
      return run(async () => {
        if (!data!.cycles.find((c) => c.id === v.cycleId)?.active) await setActiveCycle(v.cycleId);
        navigate(`/zyklus?besuch=${encodeURIComponent(v.id)}`);
      });
    }
    return (
      <li key={v.id} className="flex items-center gap-1 border-b last:border-0" data-invoice-visit={v.id}>
        <div className="min-w-0 flex-1">
        {selectable ? (
          <div className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 px-1 py-3.5", busy && "opacity-60")}>
            <input type="checkbox" className="size-7 shrink-0 cursor-pointer accent-primary sm:size-5" disabled={busy}
              aria-label={`${dateDE(v.date)} ${visitName} ${checked ? "in dieser Abrechnung" : "auswählen"}`}
              checked={checked} onChange={() => run(() => assignVisits(invoice!.id, [v.id], mode === "available"))} />
            {content}
          </div>
        ) : (
          <Link className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-3.5 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary" href={`/zyklus?besuch=${encodeURIComponent(v.id)}`} title="Besuch im Durchgang anzeigen"
            onNavigate={(event) => { event.preventDefault(); showVisit(); }}>{content}</Link>
        )}
        {v.gross && <div className={cn("pb-2", selectable && "pl-11")}><GrossDuration visit={v} /></div>}
        </div>
        {selectable && (
          <Popover open={visitActionsId === v.id} onOpenChange={(open) => setVisitActionsId(open ? v.id : undefined)}>
            <PopoverTrigger render={<Button variant="ghost" size="icon" className="size-11 shrink-0" disabled={busy} aria-label={`Aktionen für Besuch vom ${dateDE(v.date)} bei ${visitName}`} />}>
              <MoreHorizontal className="size-4" aria-hidden />
            </PopoverTrigger>
            <PopoverContent align="end" className="grid w-64 gap-1 p-1">
              <Button variant="ghost" className="min-h-11 justify-start" onClick={showVisit}>Im Durchgang anzeigen</Button>
              {mode === "available" && <Button variant="ghost" className="min-h-11 justify-start" onClick={() => { setVisitActionsId(undefined); run(() => setExcluded([v.id], true)); }}><Ban className="size-4" aria-hidden />Nicht abrechnen</Button>}
            </PopoverContent>
          </Popover>
        )}
        {mode === "unassigned" && (
          <Button size="icon-sm" variant="ghost" title="Diesen Besuch grundsätzlich nicht abrechnen" aria-label={`Besuch vom ${dateDE(v.date)} nicht abrechnen`} disabled={busy}
            onClick={() => run(() => setExcluded([v.id], true))}><Ban className="size-4 text-muted-foreground" aria-hidden /></Button>
        )}
        {mode === "excluded" && <Button size="icon-sm" variant="ghost" title="Wieder abrechenbar machen" aria-label={`Besuch vom ${dateDE(v.date)} wieder abrechenbar machen`} disabled={busy} onClick={() => run(() => setExcluded([v.id], false))}><RotateCcw className="size-4" aria-hidden /></Button>}
      </li>
    );
  }

  function invoiceNavigation() {
    return (
      <>
        <section aria-label="Beträge dieses Durchgangs" className="mb-4 rounded-lg border bg-muted/30 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div><p className="flex items-center gap-1 text-xs text-muted-foreground"><Receipt className="size-3.5 shrink-0" aria-hidden />In Abrechnung</p><p className="mt-1 text-lg font-semibold tabular-nums">{money(inInvoiceTotal / 100)} €</p></div>
            {amounts.submitted > 0 && <div><p className="flex items-center gap-1 text-xs text-muted-foreground"><Send className="size-3.5 shrink-0" aria-hidden />Abgegeben</p><p className="mt-1 text-lg font-semibold tabular-nums">{money(amounts.submitted / 100)} €</p></div>}
            {amounts.paid > 0 && <div><p className="flex items-center gap-1 text-xs text-muted-foreground"><CircleCheck className="size-3.5 shrink-0" aria-hidden />Abgerechnet</p><p className="mt-1 text-lg font-semibold tabular-nums">{money(amounts.paid / 100)} €</p></div>}
            <div><p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3.5 shrink-0" aria-hidden />Noch offen · geschätzt</p><p className="mt-1 text-lg font-semibold tabular-nums">≈ {money(openTotal)} €</p></div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Inklusive geplanter Besuche.{missingOpenDistance && " Fehlende Kilometer sind nicht enthalten."}</p>
        </section>
        <Button className="mb-4 w-full justify-start" disabled={busy} onClick={() => newInvoice()}><Plus className="size-4" aria-hidden />Neue Abrechnung</Button>
        <div className="mb-6">
          {invoices.map((item) => {
            const rows = visitsOf(item);
            const itemPages = item.snapshot?.pages ?? paginate(rows);
            return (
              <div key={item.id} data-invoice-card={item.id} className={cn("mb-2 rounded-lg border border-transparent", invoice?.id === item.id && "border-primary/20 bg-primary/5")}>
                <Link href={url(item)} onClick={() => { setPreview(false); setInvoiceDrawerOpen(false); }} aria-current={invoice?.id === item.id ? "page" : undefined} className="block rounded-lg p-3 hover:bg-muted/50">
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold">{invoiceTitle(item)}<ChevronRight className="size-4 text-muted-foreground" aria-hidden /></span>
                  <span className="mt-1 block text-xs text-muted-foreground">{periodOf(rows)}</span>
                  <span className="mt-3 flex justify-between gap-2 text-xs"><span className="text-muted-foreground">{rows.length} Besuche</span><strong className="tabular-nums">{money(itemPages.reduce((a, p) => a + p.totals.payout, 0))} €</strong></span>
                  <Badge variant="outline" className={cn("mt-3 rounded-full", item.completedAt ? "border-success/30 bg-success/5 text-success" : "bg-muted/50 text-muted-foreground")}>{item.completedAt ? <><BadgeCheck className="size-3.5" aria-hidden />{invoicePaidAt(item, cycleVisits) ? "Abgerechnet" : "Abgegeben"}</> : "Entwurf"}</Badge>
                </Link>
              </div>
            );
          })}
        </div>
        <Link href={url()} onClick={() => setInvoiceDrawerOpen(false)} aria-current={unassignedView ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 border-t px-2 pt-5 text-sm font-medium hover:text-primary", unassignedView && "text-primary")}>
          <Inbox className="size-4 shrink-0" aria-hidden /><span>Noch nicht zugeordnet</span><Badge variant="secondary" className="ml-auto">{available.length}</Badge>
        </Link>
        <p className="px-2 pt-2 text-xs leading-relaxed text-muted-foreground">Durchgeführte Besuche ohne Abrechnung.</p>
      </>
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
      {!preview && <div className="print:hidden"><DeadlineBanner cycleId={cycle.id} /></div>}
      {!preview && (!invoices.length ? (
        <section className="grid justify-items-center gap-5 rounded-xl border bg-card px-6 py-14 text-center print:hidden sm:py-20" aria-label="Erste Abrechnung">
          <span className="grid size-14 place-items-center rounded-xl bg-primary/5 text-primary"><Receipt className="size-7" aria-hidden /></span>
          <div className="grid max-w-md gap-3">
            <h2 className="text-2xl font-semibold">Reisekosten abrechnen</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{available.length
              ? `${available.length} ${available.length === 1 ? "durchgeführter Besuch ist bereit" : "durchgeführte Besuche sind bereit"}. Erstellen Sie einen Entwurf und wählen Sie die Besuche aus, die Sie abrechnen möchten.`
              : "Erstellen Sie Ihren ersten Entwurf. Durchgeführte Besuche können Sie anschließend direkt zuordnen."}</p>
          </div>
          <Button size="lg" disabled={busy} onClick={() => newInvoice()}><Plus className="size-4" aria-hidden />Erste Abrechnung anlegen</Button>
          <p className="text-xs text-muted-foreground">Es werden noch keine Besuche automatisch zugeordnet.</p>
        </section>
      ) : (
      <div className="min-w-0 overflow-hidden rounded-xl border bg-card print:hidden lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Abrechnungen" className="hidden border-r bg-muted/15 p-4 lg:block">
          <h2 className="mb-4 text-sm font-semibold">Meine Abrechnungen</h2>
          {invoiceNavigation()}
        </aside>
        <section className="min-w-0 p-4 sm:p-6">
          <Button variant="outline" className="mb-5 min-h-12 w-full justify-between px-3 lg:hidden" onClick={() => setInvoiceDrawerOpen(true)} aria-label={`Abrechnung auswählen: ${invoice ? `${invoiceTitle(invoice)}, ${invoiceStatus}` : "Noch nicht zugeordnet"}`}>
            <span className="truncate">{invoice ? `${invoiceTitle(invoice)} · ${invoiceStatus}` : "Noch nicht zugeordnet"}</span><ChevronDown className="size-4 shrink-0" aria-hidden />
          </Button>
          {invoice ? (
            <>
              {!completed && [...selected, ...available].some((v) => v.purpose === "Unterrichtsbesuch" && !v.gross) && (
                <Alert aria-label="Brutto-Zeit Rechner für den Durchgang" className="mb-4 border-warning/40 bg-warning/10">
                  <TriangleAlert className="text-warning" aria-hidden />
                  <AlertTitle>Brutto-Zeit fehlt</AlertTitle>
                  <AlertDescription>
                    <p className="!mb-0">Gilt für alle noch nicht eingereichten Besuche dieses Durchgangs.</p>
                    <GrossTimesButton cycleId={cycle.id} triggerVariant="link" triggerClassName="h-auto min-h-11 justify-start px-0 py-1 text-left underline max-md:px-0" />
                  </AlertDescription>
                </Alert>
              )}
              <div className="rounded-lg border bg-muted/20 p-4 sm:p-5">
                <p className="mb-2 text-xs text-muted-foreground">{cycle.name}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-2xl font-semibold">{invoiceTitle(invoice)}</h2>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn("rounded-full", completed ? "border-success/30 bg-success/5 text-success" : "border-primary/20 text-primary")}>{completed && <BadgeCheck className="size-3.5" aria-hidden />}{invoiceStatus}</Badge>
                    <Popover open={actionsOpen} onOpenChange={setActionsOpen}>
                      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Aktionen für ${invoiceTitle(invoice)}`} title="Abgeben, wieder öffnen oder löschen" />}>
                        <MoreHorizontal className="size-4" aria-hidden />
                      </PopoverTrigger>
                      <PopoverContent align="end" className="grid w-64 gap-1 p-1">
                        {completed ? (
                          <>
                            <Button variant="ghost" className="justify-start" disabled={busy} onClick={() => { setActionsOpen(false); setConfirm(paidAt ? "unpaid" : "paid"); }}><BadgeCheck className="size-4" aria-hidden />{paidAt ? "Zahlung zurücknehmen" : "Zahlung erhalten"}</Button>
                            <Button variant="ghost" className="justify-start" disabled={busy} onClick={() => { setActionsOpen(false); setConfirm("reopen"); }}><RotateCcw className="size-4" aria-hidden />Wieder öffnen</Button>
                          </>
                        ) : (
                          <>
                            <Button variant="ghost" className="justify-start" disabled={busy || !selected.length || !!missing.length} onClick={() => { setActionsOpen(false); setConfirm("complete"); }}><BadgeCheck className="size-4" aria-hidden />Als abgegeben markieren</Button>
                            <p className="px-3 pb-2 text-xs text-muted-foreground">Erst nach dem Einreichen bestätigen.</p>
                            <Button variant="ghost" className="justify-start border-t text-destructive" disabled={busy} onClick={() => { setActionsOpen(false); setConfirm("delete"); }}><Trash2 className="size-4" aria-hidden />Entwurf löschen</Button>
                          </>
                        )}
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{periodOf(selected)}</p>
                {invoice.legacy && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Aus bisherigen Einzelmarkierungen übernommen, nach Abrechnungsdatum gruppiert. Die ursprüngliche Zusammenstellung ist nicht bekannt.</p>}
                {!completed && !preview && [...selected, ...available].some((v) => v.purpose === "Unterrichtsbesuch" && !v.gross) && (
                  <div role="group" aria-label="Brutto-Zeit Rechner für den Durchgang" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                    <p className="text-xs text-muted-foreground">Brutto-Zeiten für offene Unterrichtsbesuche dieses Durchgangs berechnen.</p>
                    <GrossTimesButton cycleId={cycle.id} />
                  </div>
                )}
                <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t pt-4">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Wallet className="size-3.5 shrink-0" aria-hidden />Auszahlungsbetrag</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums">{money(sum)} <span className="text-xl font-normal text-muted-foreground">€</span></p>
                    <p className="mt-2 text-xs text-muted-foreground">{selected.length} Besuche · {km} km · {pages.length} {pages.length === 1 ? "Blattseite" : "Blattseiten"}</p>
                  </div>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="size-4 shrink-0 text-muted-foreground" aria-hidden />Besuche in dieser Abrechnung</h3>
                {!completed && selected.length > 0 && <Button size="xs" variant="ghost" disabled={busy} onClick={() => run(() => assignVisits(invoice.id, selected.map((v) => v.id), false))}>Alle abwählen</Button>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{completed ? `Abgegeben am ${dateDE(invoice.completedAt!)}. Gespeicherter Stand, schreibgeschützt.` : "Abwählen entfernt nur die Zuordnung. Der Besuch bleibt erhalten."}</p>
              {selected.length ? <ul className="mt-3" aria-label="Besuche dieser Abrechnung">{selected.map((v) => visitRow(v, "invoice"))}</ul> : <p className="my-8 text-sm text-muted-foreground">Dieser Entwurf ist noch leer. Fügen Sie Besuche hinzu.</p>}
              {missing.length > 0 && <Alert variant="destructive" className="mt-4"><TriangleAlert aria-hidden /><AlertTitle>Kilometer fehlen</AlertTitle><AlertDescription>Bitte die betroffenen Besuche ergänzen. Export und Abschluss sind bis dahin gesperrt.</AlertDescription></Alert>}
              {!completed && (
                <details key={invoice.id} open className="mt-5 rounded-lg border border-primary/20 p-4">
                  <summary className="cursor-pointer text-sm font-medium">Besuche hinzufügen ({available.length})</summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Über die Checkbox ordnen Sie den Besuch direkt diesem Entwurf zu. Besuche anderer Abrechnungen werden nicht angeboten.</p>
                  {available.length > 0 && <Button size="sm" variant="outline" className="mt-3" disabled={busy} onClick={() => run(() => assignVisits(invoice.id, available.map((v) => v.id), true))}><Plus className="size-4" aria-hidden />Alle hinzufügen ({available.length})</Button>}
                  {available.length ? <ul className="mt-2" aria-label="Besuche hinzufügen">{available.map((v) => visitRow(v, "available"))}</ul> : <p className="mt-4 text-sm text-muted-foreground">Keine weiteren durchgeführten Besuche verfügbar.</p>}
                </details>
              )}
              <div className="mt-6 grid gap-3 border-t pt-5">
                {completed ? (
                  <>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" aria-hidden />Abrechnung und Exportdaten gespeichert</span>
                    <Button size="lg" className="min-h-12 w-full gap-3 px-7 font-semibold sm:ml-auto sm:w-auto" disabled={busy || !selected.length || !!missing.length} onClick={openPreview}><Printer className="size-5" aria-hidden />Drucken<ArrowRight className="size-4" aria-hidden /></Button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">Im nächsten Schritt prüfen Sie das Formular und wählen Drucken / PDF oder Excel.</p>
                    <Button size="lg" className="min-h-12 w-full gap-3 px-7 font-semibold sm:ml-auto sm:w-auto" disabled={busy || !selected.length || !!missing.length} onClick={openPreview}><FileOutput className="size-5" aria-hidden />Abgeben<ArrowRight className="size-4" aria-hidden /></Button>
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
      ))}
      <Dialog open={invoiceDrawerOpen && !preview && invoices.length > 0} onOpenChange={setInvoiceDrawerOpen}>
        <DialogContent className="!top-auto !bottom-0 !left-0 !max-h-[85dvh] !max-w-none !translate-x-0 !translate-y-0 !rounded-b-none rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
          <DialogHeader>
            <DialogTitle>Meine Abrechnungen</DialogTitle>
            <DialogDescription>Abrechnung auswählen oder einen neuen Entwurf anlegen.</DialogDescription>
          </DialogHeader>
          {invoiceNavigation()}
        </DialogContent>
      </Dialog>
      {invoice && profile && pages.length > 0 && (
        <section className={cn("min-w-0", !preview && "hidden print:block")} aria-label="Druckvorschau">
          <div className="mb-5 grid gap-4 rounded-xl border bg-card p-4 print:hidden sm:p-5">
            <Button variant="ghost" size="sm" className="w-fit -ml-2" onClick={() => setPreview(false)}><ArrowLeft className="size-4" aria-hidden />Zur Abrechnung</Button>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold"><FileCheck2 className="size-5 text-primary" aria-hidden />{completed ? "Drucken" : "Prüfen & ausgeben"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{invoiceTitle(invoice)} · {money(sum)} € · {pages.length} {pages.length === 1 ? "Blattseite" : "Blattseiten"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy || !!missing.length} onClick={() => output("print")}><Printer className="size-4" aria-hidden />Drucken / PDF</Button>
                <Button variant="outline" disabled={busy || !!missing.length} onClick={() => output("xlsx")}><FileSpreadsheet className="size-4" aria-hidden />Excel herunterladen</Button>
              </div>
            </div>
            {missingGross.length > 0 && (
              <Alert className="border-warning/40 bg-warning/10 print:hidden">
                <TriangleAlert aria-hidden />
                <AlertTitle>Brutto-Zeiten für {missingGross.length} {missingGross.length === 1 ? "Unterrichtsbesuch fehlt" : "Unterrichtsbesuche fehlen"}</AlertTitle>
                <AlertDescription className="grid gap-3">
                  <p>Die markierten Besuche enthalten noch keine Brutto-Anpassung (Abfahrt bis Rückkehr). Prüfen Sie vor dem Drucken, ob die reinen UB-Zeiten korrekt sind. Die Warnung verhindert den Druck nicht.</p>
                  <ul className="grid gap-1">
                    {missingGross.map((visit) => <li key={visit.id}>{dateDE(visit.date)} · {names[visit.studentId ?? ""] ?? visit.purpose}</li>)}
                  </ul>
                  {completed
                    ? <p>Diese Abrechnung wurde bereits abgegeben; ihr gespeicherter Stand bleibt unverändert. Öffnen Sie sie erneut, wenn Sie Zeiten korrigieren müssen.</p>
                    : <div className="grid gap-1">
                        <GrossTimesButton cycleId={cycle.id} triggerClassName="w-fit" />
                        <p className="text-xs">Der Rechner passt alle noch nicht eingereichten Besuche dieses Durchgangs an, nicht nur diese Abrechnung.</p>
                      </div>}
                </AlertDescription>
              </Alert>
            )}
            {!completed && <p className="text-xs text-muted-foreground">Prüfen Sie die Angaben vor der Ausgabe. Nach dem Einreichen markieren Sie die Abrechnung über das Aktionsmenü als abgegeben.</p>}
          </div>
          {preview ? <FitSheet><Sheet profile={profile} pages={pages} printDate={printDate} /></FitSheet> : <Sheet profile={profile} pages={pages} printDate={printDate} />}
          {completed && <p className="mt-4 flex items-center gap-2 text-sm text-success print:hidden"><BadgeCheck className="size-4" aria-hidden />Abgegeben am {dateDE(invoice.completedAt!)} · gespeicherter Stand</p>}
        </section>
      )}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground print:hidden"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />Für Coaching-, Ausbildungs- und Praxissemester-Veranstaltungen separate Abrechnungen einreichen. Dienstreisegenehmigungen beifügen, ausdrucken und unterschreiben.</p>
      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "complete" ? `${invoice ? invoiceTitle(invoice) : "Abrechnung"} als abgegeben markieren?` : confirm === "reopen" ? "Abrechnung wieder öffnen?" : confirm === "paid" ? "Zahlung erhalten?" : confirm === "unpaid" ? "Zahlung zurücknehmen?" : "Entwurf löschen?"}</DialogTitle>
            <DialogDescription>{confirm === "complete" ? `Nur nach dem Einreichen bestätigen. Diese Abrechnung mit ${selected.length} Besuchen wird als abgegeben markiert und schreibgeschützt. Angaben, Beträge und persönliche Daten werden für spätere Exporte gespeichert.` : confirm === "reopen" ? `Die Abrechnung wird wieder ein Entwurf. Die Besuche bleiben zugeordnet, gelten aber nicht mehr als abgegeben. Der gespeicherte Exportstand wird verworfen.${paidAt ? " Die Zahlungsmarkierung wird ebenfalls entfernt." : ""}` : confirm === "paid" ? "Bestätigen Sie den Zahlungseingang für alle Besuche dieser Abrechnung. Der gespeicherte Exportstand bleibt unverändert." : confirm === "unpaid" ? "Die Besuche gelten wieder als abgegeben, aber noch nicht bezahlt." : "Die Besuche bleiben erhalten und stehen anschließend wieder ohne Zuordnung zur Verfügung."}</DialogDescription>
          </DialogHeader>
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirm(undefined)}>Abbrechen</Button>
            <Button disabled={busy || !invoice} onClick={() => run(async () => {
              if (!invoice) return;
              if (confirm === "complete") { await completeInvoice(invoice.id); setPreview(false); }
              else if (confirm === "reopen") await reopenInvoice(invoice.id);
              else if (confirm === "paid" || confirm === "unpaid") await setInvoicePaid(invoice.id, confirm === "paid");
              else { await deleteInvoice(invoice.id); navigate(url()); }
              setConfirm(undefined);
            })}>{confirm === "complete" ? "Als abgegeben markieren" : confirm === "reopen" ? "Wieder öffnen" : confirm === "paid" ? "Zahlung erhalten" : confirm === "unpaid" ? "Zahlung zurücknehmen" : "Entwurf löschen"}</Button>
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
