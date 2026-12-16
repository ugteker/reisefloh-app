"use client";

import { Suspense, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Database, Smartphone, Landmark, MapPin, Settings, Sparkles, User, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { DefaultDurationsEditor } from "@/components/DefaultDurationsEditor";
import { DataPanel } from "@/components/DataPanel";
import { InstallApp } from "@/components/InstallApp";
import { HintsToggle } from "@/components/HintsToggle";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isBankComplete } from "@/lib/validation/schemas";
import { StepBank } from "@/components/wizard/StepBank";
import { StepPersonal } from "@/components/wizard/StepPersonal";
import { StartLocationsEditor } from "@/components/wizard/StartLocationsEditor";
import { getProfile, seedStartLocations } from "@/lib/db/profile";
import type { TeacherProfile } from "@/lib/db/types";

const SECTIONS: { value: string; label: string; Icon: LucideIcon }[] = [
  { value: "personal", label: "Persönliches", Icon: User },
  { value: "bank", label: "Bank", Icon: Landmark },
  { value: "start", label: "Startorte", Icon: MapPin },
  { value: "times", label: "Standarddauer", Icon: Clock },
  { value: "data", label: "Daten", Icon: Database },
  { value: "app", label: "App", Icon: Smartphone },
];

export default function EinstellungenPage() {
  return <Suspense fallback={<p>Lädt …</p>}><Einstellungen /></Suspense>;
}

function Einstellungen() {
  const router = useRouter();
  const param = useSearchParams().get("tab");
  const tab = SECTIONS.some((x) => x.value === param) ? param : null;
  const current = SECTIONS.find((x) => x.value === tab);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  useEffect(() => {
    getProfile().then(setProfile);
  }, []);
  if (!profile) return <p>Lädt …</p>;

  const saved = async (p: TeacherProfile) => {
    setProfile(p);
    await seedStartLocations(p);
    toast.success("Gespeichert.");
  };

  return (
    <div className="grid gap-4">
      <h1 className="flex flex-wrap items-center gap-x-2 text-2xl font-semibold"><Settings className="size-6 shrink-0" aria-hidden />Einstellungen{current && <span className="text-muted-foreground md:hidden">· {current.label}</span>}</h1>
      {!tab && (
        <ul className="grid divide-y rounded-lg border md:hidden">
          {SECTIONS.map(({ value, label, Icon }) => (
            <li key={value}>
              <Link href={`/einstellungen?tab=${value}`} className="flex min-h-12 items-center gap-3 px-4 py-2 font-medium">
                <Icon className="size-5 text-muted-foreground" aria-hidden />{label}
                <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <Link href="/einstellungen" className="flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary md:hidden">
          <ChevronLeft className="size-4" aria-hidden />Einstellungen
        </Link>
      )}
      <Tabs value={tab ?? "personal"} onValueChange={(v) => router.replace(`/einstellungen?tab=${v}`)} className={tab ? undefined : "max-md:hidden"}>
        <TabsList className="hidden justify-start md:inline-flex">
          {SECTIONS.map(({ value, label, Icon }) => (
            <TabsTrigger key={value} value={value}><Icon aria-hidden />{label}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="personal" className="pt-4 max-md:pt-0 max-w-xl grid gap-8">
          <StepPersonal profile={profile} onDone={saved} submitLabel="Speichern" />
          <HintsToggle />
        </TabsContent>
        <TabsContent value="bank" className="pt-4 max-md:pt-0 max-w-xl">
          {!isBankComplete(profile) && <p className="mb-4 text-sm text-muted-foreground">Noch keine Bankverbindung hinterlegt. Sie wird erst für die Abrechnung benötigt.</p>}
          <StepBank profile={profile} onDone={saved} submitLabel="Speichern" />
        </TabsContent>
        <TabsContent value="start" className="pt-4 max-md:pt-0 max-w-xl">
          <StartLocationsEditor />
        </TabsContent>
        <TabsContent value="times" className="pt-4 max-md:pt-0 max-w-xl">
          <DefaultDurationsEditor />
        </TabsContent>
        <TabsContent value="data" className="pt-4 max-md:pt-0 max-w-xl">
          <DataPanel />
        </TabsContent>
        <TabsContent value="app" className="pt-4 max-md:pt-0 max-w-xl grid gap-4">
          <InstallApp />
          <Link href="/?start" className="flex w-fit items-center gap-2 text-sm font-medium text-primary underline underline-offset-2">
            <Sparkles className="size-4" aria-hidden />App-Vorstellung ansehen
          </Link>
        </TabsContent>
      </Tabs>
    </div>
  );
}
