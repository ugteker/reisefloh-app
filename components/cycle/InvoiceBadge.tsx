"use client";

import Link from "next/link";
import { BadgeCheck, Receipt } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/db";
import { invoiceTitle } from "@/lib/db/invoices";

export function InvoiceBadge({ invoiceId, paidAt }: { invoiceId: string; paidAt?: string }) {
  const invoice = useLiveQuery(() => db.invoices.get(invoiceId), [invoiceId]);
  if (!invoice) return null;
  const Icon = invoice.completedAt ? BadgeCheck : Receipt;
  return (
    <Link
      href={`/abrechnung?invoice=${encodeURIComponent(invoice.id)}`}
      title={`${invoiceTitle(invoice)} öffnen`}
      className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2 py-0.5 text-xs hover:underline ${invoice.completedAt ? "border-success/30 bg-success/5 text-success" : "border-primary/20 bg-primary/5 text-primary"}`}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {paidAt ? `Abgerechnet · ${String(invoice.number).padStart(2, "0")}` : invoice.completedAt ? `Abgegeben · ${String(invoice.number).padStart(2, "0")}` : `${invoiceTitle(invoice)} · In Abrechnung`}
    </Link>
  );
}
