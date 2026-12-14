import Link from "next/link";
import { Car, Check, FileText, Navigation, Printer } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Phone({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="img" aria-label={label} className="w-60 shrink-0 select-none rounded-[2rem] border-4 border-foreground/80 bg-background p-3 shadow-xl">
      <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted" />
      <div aria-hidden className="grid gap-2 text-left text-xs">{children}</div>
    </div>
  );
}

function Feature({ title, text, flip, children }: { title: string; text: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <article className={cn("grid items-center justify-items-center gap-6 text-center md:grid-cols-2 md:text-left", flip && "md:[&>:first-child]:order-2")}>
      <div className="grid gap-2">
        <h3 className="text-xl font-bold tracking-tight">{title}</h3>
        <p className="text-muted-foreground">{text}</p>
      </div>
      <div className="animate-in fade-in slide-in-from-bottom-3 duration-500 motion-reduce:animate-none">{children}</div>
    </article>
  );
}

const VISITS = [
  { name: "A. Muster", done: true, km: "24 km" },
  { name: "B. Beispiel", done: true, km: "12 km" },
  { name: "C. Probe", done: false, km: "31 km" },
];

export function FeatureShowcase() {
  return (
    <section aria-label="Funktionen" className="grid gap-14 py-4">
      <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Besuche eintragen, Route starten, Abrechnung fertig.</h2>
      <Feature title="Alle Besuche und Kosten im Blick." text="Was erledigt ist, was ansteht und was es bisher kostet.">
        <Phone label="Beispiel: Besuche mit Status und Kosten">
          <div className="rounded-lg bg-primary/10 p-3">
            <p className="text-muted-foreground">Fahrtkosten bisher</p>
            <p className="text-2xl font-bold">38,50 €</p>
          </div>
          {VISITS.map((v) => (
            <div key={v.name} className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="font-medium">{v.name}</span>
              <span className="flex items-center gap-1.5 text-muted-foreground">{v.km}{v.done ? <Check className="size-4 text-primary" /> : <span className="rounded-full bg-muted px-2 py-0.5">geplant</span>}</span>
            </div>
          ))}
        </Phone>
      </Feature>
      <Feature flip title="Ein Tipp, und die Navigation startet." text="Ihr nächster Besuch mit Abfahrtszeit und Route direkt zur Schule.">
        <Phone label="Beispiel: Nächster Besuch mit Routen-Button">
          <div className="rounded-lg border p-3">
            <p className="font-semibold">Als Nächstes</p>
            <div className="mt-2 flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1.5 font-semibold"><Car className="size-4" />Heute losfahren um 07:45</div>
            <p className="mt-2 font-medium">Do · 10:15</p>
            <p className="text-muted-foreground">Musterschule · 24 km (28 min)</p>
            <span className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-primary py-2 font-medium text-primary-foreground ring-4 ring-primary/25"><Navigation className="size-4" />Route</span>
          </div>
        </Phone>
      </Feature>
      <Feature title="Das offizielle Formular, fertig ausgefüllt." text="Drucken oder als Excel exportieren, ohne Abtippen.">
        <Phone label="Beispiel: ausgefüllte Reisekostenabrechnung">
          <div className="rounded-lg border p-3">
            <p className="flex items-center gap-1.5 font-semibold"><FileText className="size-4" />Reisekostenabrechnung</p>
            <div className="mt-2 grid gap-1.5">
              {[70, 100, 85, 60].map((w, i) => <span key={i} className="h-2 rounded bg-muted" style={{ width: `${w}%` }} />)}
            </div>
            <p className="mt-3 flex justify-between border-t pt-2 font-semibold"><span>Auszahlung</span><span>38,50 €</span></p>
          </div>
          <span className="flex items-center justify-center gap-1.5 rounded-md bg-primary py-2 font-medium text-primary-foreground ring-4 ring-primary/25"><Printer className="size-4" />Drucken</span>
        </Phone>
      </Feature>
      <div className="grid justify-items-center gap-2">
        <Link href="/einrichtung" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto sm:px-10")}>Los geht’s</Link>
        <p className="text-sm text-muted-foreground">Kostenlos, ohne Anmeldung, Ihre Daten bleiben auf dem Gerät.</p>
      </div>
    </section>
  );
}
