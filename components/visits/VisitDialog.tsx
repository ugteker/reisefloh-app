"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Visit } from "@/lib/db/types";
import { VisitForm } from "./VisitForm";

interface Props {
  /** null closes the dialog; `{}` opens it for a new visit, `{ studentId }` for a new visit of that person, `{ visit }` for editing */
  target: { visit?: Visit; studentId?: string; originalVisit?: Visit; removeGross?: boolean } | null;
  onClose: () => void;
  onDelete?: (v: Visit) => void;
}

/** Create or edit a visit in place (expanded student row or "Sonstige Dienstgeschäfte" in Zyklus). */
export function VisitDialog({ target, onClose, onDelete }: Props) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{target?.visit ? "Besuch bearbeiten" : target?.studentId ? "Besuch eintragen" : "Neues Dienstgeschäft"}</DialogTitle>
        </DialogHeader>
        {target && <VisitForm visit={target.visit} originalVisit={target.originalVisit} initialRemoveGross={target.removeGross} studentId={target.studentId} onDone={onClose} onDelete={onDelete} />}
      </DialogContent>
    </Dialog>
  );
}
