"use client";

import { useEffect, useState } from "react";
import { Clock, Database, Smartphone, Landmark, MapPin, Settings, Sparkles, User } from "lucide-react";
import Link from "next/link";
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

export default function EinstellungenPage() {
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
      <h1 className="flex flex-wrap items-center gap-x-2 text-2xl font-semibold"><Settings className="size-6 shrink-0" aria-hidden />Einstellungen</h1>
      <Tabs defaultValue="personal">
        <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&>*]:flex-none [&>*]:px-4">
          <TabsTrigger value="personal"><User aria-hidden />Persönliches</TabsTrigger>
          <TabsTrigger value="bank"><Landmark aria-hidden />Bank</TabsTrigger>
          <TabsTrigger value="start"><MapPin aria-hidden />Startorte</TabsTrigger>
          <TabsTrigger value="times"><Clock aria-hidden />Standarddauer</TabsTrigger>
          <TabsTrigger value="data"><Database aria-hidden />Daten</TabsTrigger>
          <TabsTrigger value="app"><Smartphone aria-hidden />App</TabsTrigger>
        </TabsList>
        <TabsContent value="personal" className="pt-4 max-w-xl grid gap-8">
          <StepPersonal profile={profile} onDone={saved} submitLabel="Speichern" />
          <HintsToggle />
        </TabsContent>
        <TabsContent value="bank" className="pt-4 max-w-xl">
          {!isBankComplete(profile) && <p className="mb-4 text-sm text-muted-foreground">Noch keine Bankverbindung hinterlegt. Sie wird erst für die Abrechnung benötigt.</p>}
          <StepBank profile={profile} onDone={saved} submitLabel="Speichern" />
        </TabsContent>
        <TabsContent value="start" className="pt-4 max-w-xl">
          <StartLocationsEditor />
        </TabsContent>
        <TabsContent value="times" className="pt-4 max-w-xl">
          <DefaultDurationsEditor />
        </TabsContent>
        <TabsContent value="data" className="pt-4 max-w-xl">
          <DataPanel />
        </TabsContent>
        <TabsContent value="app" className="pt-4 max-w-xl grid gap-4">
          <InstallApp />
          <Link href="/?start" className="flex w-fit items-center gap-2 text-sm font-medium text-primary underline underline-offset-2">
            <Sparkles className="size-4" aria-hidden />App-Vorstellung ansehen
          </Link>
        </TabsContent>
      </Tabs>
    </div>
  );
}
