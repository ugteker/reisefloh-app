"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { CalendarRange, Receipt, Settings } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/db";
import { isPlanned } from "@/lib/calc/calc";
import { useHintsOn } from "@/lib/hints";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemePicker";

const LINKS = [
  { href: "/zyklus", label: "Durchgang", Icon: CalendarRange, also: "/besuche" },
  { href: "/abrechnung", label: "Abrechnung", Icon: Receipt },
  { href: "/einstellungen", label: "Einstellungen", Icon: Settings },
];

export function Nav() {
  const path = usePathname();
  const hints = useHintsOn();
  const counts = useLiveQuery(async () => ({ students: await db.students.count(), visits: await db.visits.count(), done: await db.visits.filter((v) => !isPlanned(v)).count() }), []);
  const profile = useLiveQuery(async () => (await db.profile.get("profile")) ?? null, []);
  const router = useRouter();
  // first login: every page leads to the welcome page (and from there into the setup wizard) until setup is completed (legal pages stay reachable)
  const setup = path.startsWith("/einrichtung");
  const admin = path.startsWith("/admin");
  const open = setup || admin || path === "/" || path === "/uebertragen" || path === "/impressum" || path === "/datenschutz" || path === "/hilfe";
  useEffect(() => {
    if (profile !== undefined && !profile?.setupComplete && !open) router.replace("/");
  }, [profile, open, router]);
  if (admin) return null;
  const help = (
    <a href="/hilfe" target={setup ? "_blank" : undefined} rel={setup ? "noopener" : undefined}
      className="flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
      aria-label={setup ? "Hilfe (öffnet einen neuen Tab)" : undefined}>
      Hilfe
    </a>
  );
  if (setup) return <header className="print:hidden flex items-center justify-end px-4 pt-2"><ThemeToggle className="size-11" />{help}</header>;
  const journey = hints && counts?.done === 0;
  return (
    <header className="print:hidden md:sticky md:top-0 md:z-40 md:border-b md:bg-background/85 md:backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 pt-4 md:grid md:grid-cols-[1fr_auto_1fr] md:px-6 md:py-2">
        <Link href="/zyklus" className="flex w-fit items-center gap-2" aria-label="Reisefloh, zur Startseite">
          <Logo plain className="h-6 w-auto text-primary" />
          <span className="text-lg font-semibold tracking-tight">Reisefloh</span>
        </Link>
    {profile?.setupComplete && <nav aria-label="Hauptmenü" className="pointer-events-none fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 px-3 md:pointer-events-auto md:static md:px-0">
      <ul className="pointer-events-auto mx-auto flex w-full max-w-md gap-1 rounded-full border border-white/40 bg-background/60 p-1.5 shadow-lg backdrop-blur-xl supports-[not(backdrop-filter:blur(1px))]:bg-background md:w-fit md:max-w-full md:border-border md:bg-background md:p-1 md:shadow-none md:backdrop-blur-none dark:border-white/10">
        {LINKS.map((l) => {
          const active = path.startsWith(l.href) || (!!l.also && path.startsWith(l.also));
          const later = l.href === "/abrechnung" && journey;
          return (
            <li key={l.href} className="flex-1 md:flex-none">
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground md:flex-none md:flex-row md:gap-2 md:px-4 md:text-sm md:min-h-9",
                  active && "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary",
                  later && !active && "opacity-50",
                )}
              >
                <l.Icon className="size-4" aria-hidden />
                {l.label}
                {later && <span className="rounded-full border px-1.5 text-[0.65rem] leading-4 font-normal">Später</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>}
        <div className="ml-auto flex items-center md:ml-0 md:justify-self-end"><ThemeToggle className="size-11 md:size-9" />{help}</div>
      </div>
    </header>
  );
}
