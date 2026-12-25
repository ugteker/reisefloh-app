import { ChevronDown } from "lucide-react";
import { grossText } from "@/lib/calendar/travel";
import type { Visit } from "@/lib/db/types";
import { VisitDuration } from "./VisitDuration";

export function GrossDuration({ visit }: { visit: Visit }) {
  if (!visit.gross) return <VisitDuration visit={visit} />;
  return (
    <details className="group/gross max-w-full">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2 py-1 text-xs">
          <VisitDuration visit={visit} compact /><span>· Brutto</span><ChevronDown className="size-3.5 transition-transform group-open/gross:rotate-180" aria-hidden />
        </span>
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">{grossText(visit.gross)}</p>
    </details>
  );
}
