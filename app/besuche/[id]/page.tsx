"use client";

import { Suspense, use, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { VisitForm } from "@/components/visits/VisitForm";
import { MultiDateDialog } from "@/components/visits/MultiDateDialog";
import { ShareVisitsButton } from "@/components/cycle/ShareVisitsButton";
import { db } from "@/lib/db/db";
import type { Visit } from "@/lib/db/types";

function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [detailVisit, setDetailVisit] = useState<Visit>();
  const visit = useLiveQuery(async () => (await db.visits.get(id)) ?? null, [id]);
  const student = useLiveQuery(async () => (visit?.studentId ? await db.students.get(visit.studentId) : undefined) ?? null, [visit?.studentId]);
  const school = useLiveQuery(async () => (student ? await db.schools.get(student.schoolId) : undefined) ?? null, [student?.schoolId]);
  const invoice = useLiveQuery(async () => (visit?.invoiceId ? await db.invoices.get(visit.invoiceId) : undefined) ?? null, [visit?.invoiceId]);
  if (visit === undefined) return <p>Lädt …</p>;
  if (visit === null) return <p>Besuch nicht gefunden.</p>;
  if (student === undefined || invoice === undefined) return <p>Lädt …</p>;
  const compact = !!student && !visit.endDate && !invoice?.completedAt && !detailVisit;
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Besuch bearbeiten</h1>
        {student && <ShareVisitsButton student={student} school={school ?? undefined} visits={[visit]} />}
      </div>
      {compact ? <MultiDateDialog student={student} visit={visit} onClose={() => router.push("/zyklus")} onDetails={(_, updated) => setDetailVisit(updated)} /> : <VisitForm visit={detailVisit ?? visit} />}
    </div>
  );
}

export default function BesuchBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p>Lädt …</p>}>
      <Edit params={params} />
    </Suspense>
  );
}
