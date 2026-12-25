"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BadgeHelp,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FileQuestion,
  LockKeyhole,
  MessageSquare,
  Navigation,
  Search,
  Settings,
  Sparkles,
  Users,
  Wifi,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RequestDialog } from "@/components/RequestDialog";

const guides = [
  {
    title: "Einrichtung",
    icon: Settings,
    steps: [
      "Wählen Sie „Los geht’s“ und geben Sie Ihre persönlichen Daten und Ihre Bankverbindung ein.",
      "Legen Sie Ihre Startorte fest und wählen Sie den Zeitraum Ihres Durchgangs.",
      "Schließen Sie die Einrichtung mit „Durchgang anlegen und loslegen“ ab.",
    ],
  },
  {
    title: "Durchgänge und Lehramtsanwärter(innen)",
    icon: Users,
    steps: [
      "Öffnen Sie „Durchgang“ und fügen Sie Ihre Lehramtsanwärter(innen) mit ihren Schulen hinzu.",
      "Für einen weiteren Durchgang wählen Sie „Neuen Durchgang starten“. Der bisherige Durchgang wird archiviert; der neue beginnt ohne Lehramtsanwärter(innen).",
      "Über „Durchgang bearbeiten“ können Sie unter anderem den Zeitraum und die geplante Anzahl der Besuche ändern.",
    ],
  },
  {
    title: "Besuche eintragen",
    icon: CalendarCheck,
    steps: [
      "Wählen Sie im Durchgang bei der gewünschten Person „Besuch“.",
      "Wählen Sie Datum und Beginn. Danach erscheinen die Auswahl für das Ende und anschließend der Abfahrtsort. Über „Mehr Angaben“ ergänzen Sie bei Bedarf Fahrzeug und weitere Kosten.",
      "Beim Bearbeiten eines eintägigen Besuchs bei einer Person stehen Datum, Zeiten und Abfahrt direkt bereit. Über „Mehr Angaben“ öffnen Sie das vollständige Formular.",
      "Bei berechneter Brutto-Zeit bearbeiten Sie die Unterrichtszeit; die berechneten Zeiten und Zuschläge werden darunter angezeigt. Ändern Sie Unterrichtszeit oder Strecke, wird die Brutto-Zeit beim Speichern neu berechnet. Ist keine Route verfügbar, bleibt die Unterrichtszeit erhalten und die Brutto-Zeit wird als fehlend markiert. Über „Brutto-Berechnung entfernen“ setzen Sie nur diesen Besuch zurück.",
      "Lassen Sie die Entfernung berechnen oder tragen Sie die Kilometer selbst ein. Speichern Sie anschließend den Besuch.",
    ],
  },
  {
    title: "Als Nächstes und Navigation",
    icon: Navigation,
    steps: [
      "Öffnen Sie Ihren Durchgang. Unter „Als Nächstes“ sehen Sie Ihre geplanten, noch nicht beendeten Besuche. Gibt es keine, wird der Bereich nicht angezeigt.",
      "Wählen Sie bei einem Besuch „Route“. Google Maps öffnet sich mit dem Ziel, damit Sie die Navigation zur Schule starten können.",
      "Sind mehr als drei Besuche geplant, zeigt „Mehr“ jeweils weitere Termine.",
      "Mit „Alle Termine“ wechseln Sie zur chronologischen Übersicht aller Besuche des aktiven Durchgangs. Sie erreichen sie auch über „Termine“ neben der Personen- und Kartenansicht.",
    ],
  },
  {
    title: "Kalenderimport",
    icon: CalendarDays,
    steps: [
      "Wählen Sie im Durchgang „Kalendertermine importieren“. Bei einem leeren Durchgang ist der Import direkt verfügbar; wenn bereits Personen, aber noch keine Besuche angelegt sind, wählen Sie zuerst „Alle angelegt, weiter“.",
      "Wählen Sie eine .ics-Datei, eine HTTPS-Kalender-URL oder Google Kalender, wenn der Zugriff dafür eingerichtet wurde. Andernfalls nutzen Sie eine .ics-Datei.",
      "Prüfen Sie die erkannten Personen und Termine. Neue Personen können Sie beim Import mit ihrer Schule anlegen. Ergänzen Sie die benötigten Angaben und wählen Sie bei Bedarf „Abfahrtszeiten berechnen“. Wählen Sie anschließend die gewünschten Termine aus.",
      "Übernehmen Sie die geprüften Besuche; sie stehen automatisch zur Abrechnung bereit. Dort prüfen und exportieren Sie die Abrechnung.",
    ],
  },
  {
    title: "Abrechnung",
    icon: ClipboardList,
    steps: [
      "Öffnen Sie „Abrechnung“ und wählen Sie gegebenenfalls den gewünschten Durchgang.",
      "Starten Sie über „Erste Abrechnung anlegen“. Weitere Entwürfe legen Sie mit „Neue Abrechnung“ in der Seitenleiste an. Auf dem Handy öffnen Sie die Liste über die Auswahl oberhalb der Abrechnung. Dort stehen Entwürfe vor abgegebenen Abrechnungen, jeweils die neuesten zuerst. Statusanzeigen kennzeichnen jeden Eintrag. Es werden keine Besuche automatisch zugeordnet.",
      "Wählen Sie unter „Besuche hinzufügen“ die Checkbox eines Besuchs, um ihn dem Entwurf zuzuordnen. Erneutes Antippen der Checkbox entfernt nur die Zuordnung. Die Änderung wird sofort gespeichert; jeder Besuch kann nur zu einer Abrechnung gehören. Über das Drei-Punkte-Menü beim Besuch wählen Sie „Im Durchgang anzeigen“. Bei abgegebenen Abrechnungen öffnet ein Klick auf die Besuchszeile den Besuch direkt.",
      "Mit „Alle hinzufügen“ übernehmen Sie alle verfügbaren durchgeführten Besuche in den Entwurf. Geplante, ausgenommene und bereits anderen Abrechnungen zugeordnete Besuche bleiben unberührt.",
      "Wählen Sie „Abgeben“. Prüfen Sie das Formular und wählen Sie „Drucken / PDF“ oder „Excel herunterladen“. Der Export allein schließt die Abrechnung nicht ab.",
      "Unterrichtsbesuche ohne gespeicherte Brutto-Anpassung werden im Entwurf und vor dem Drucken markiert. Der Hinweis über der Abrechnung öffnet den Rechner für alle noch nicht eingereichten Besuche des Durchgangs; die Warnung blockiert den Druck nicht.",
      "Nach dem Einreichen öffnen Sie das Aktionsmenü (drei Punkte) neben dem Status der Abrechnung und wählen „Als abgegeben markieren“. Die Abrechnung und ihre Besuche erhalten den Status „Abgegeben“. Der gespeicherte Stand bleibt über „Drucken“ verfügbar, einschließlich Excel-Download. Im Aktionsmenü können Sie die Abrechnung über „Wieder öffnen“ erneut bearbeiten.",
      "Besuche in einem Entwurf heißen „In Abrechnung“. Nach dem Zahlungseingang wählen Sie im Aktionsmenü der abgegebenen Abrechnung „Zahlung erhalten“; die Abrechnung und ihre Besuche heißen dann „Abgerechnet“. Die Zahlungsmarkierung kann dort zurückgenommen werden.",
    ],
  },
];

const questions = [
    {
      question: "Warum erscheint mein Besuch nicht in der Abrechnung?",
      icon: FileQuestion,
      answer: "Unter „Noch nicht zugeordnet“ finden Sie durchgeführte Besuche ohne Abrechnung. Geplante Besuche erscheinen nach ihrem Termin. Bereits zugeordnete Besuche finden Sie in ihrem Entwurf oder unter „Abgegeben“. Über „Nicht abrechnen“ ausgenommene Besuche können Sie in der Liste der nicht zugeordneten Besuche wieder freigeben.",
    },
    {
      question: "Warum kann ich nicht drucken oder die Excel-Datei herunterladen?",
      icon: FileQuestion,
      answer: "Für alle angezeigten Besuche müssen Kilometer eingetragen sein. Ergänzen Sie fehlende Angaben über die in der Abrechnung verlinkten Besuche.",
    },
    {
      question: "Wie sichere ich meine Daten oder übertrage sie auf ein anderes Gerät?",
      icon: LockKeyhole,
    answer: "Wählen Sie unter „Einstellungen“ im Bereich „Daten“ den gewünschten Umfang und dann „Datei speichern“. Laden Sie die Sicherungsdatei auf dem anderen Gerät beim Start der Einrichtung oder unter „Einstellungen“ mit „Datei laden“. Alternativ direkt per WLAN: „Senden“ und auf dem anderen Gerät „Empfangen“ (oder den QR-Code scannen) mit dem angezeigten Code. Die Daten gehen dabei direkt zwischen den Geräten; klappt das im Netzwerk nicht, nutzen Sie die Sicherungsdatei. Die Datei enthält persönliche Daten und sollte sicher aufbewahrt werden.",
  },
    {
      question: "Was kann ich ohne Internet tun?",
      icon: Wifi,
    answer: "Wenn Sie Reisefloh als App installiert und einmal online geöffnet haben, können Sie gespeicherte Daten auch offline nutzen. Für eine neue Entfernungsberechnung benötigen Sie Internet; Sie können Kilometer stattdessen selbst eintragen. Der Import einer .ics-Datei benötigt keine Google-Anmeldung.",
    },
    {
      question: "Was kann ich tun, wenn mein Kalender nicht geladen wird?",
      icon: CalendarDays,
    answer: "Prüfen Sie die gewählte Quelle und Ihre Internetverbindung. Falls eine Kalender-URL im Browser blockiert wird oder Google Kalender nicht verfügbar ist, exportieren Sie Ihren Kalender als .ics-Datei und importieren Sie diese.",
    },
];

function matches(query: string, text: string) {
  const terms = query.toLocaleLowerCase("de-DE").trim().split(/\s+/).filter(Boolean);
  const content = text.toLocaleLowerCase("de-DE");
  return terms.every((term) => content.includes(term));
}

export function HelpContent() {
  const [query, setQuery] = useState("");
  const visibleGuides = guides.filter((guide) => matches(query, [guide.title, ...guide.steps].join(" ")));
  const visibleQuestions = questions.filter((item) => matches(query, `${item.question} ${item.answer}`));
  const resultCount = visibleGuides.length + visibleQuestions.length;

  return (
    <div className="mx-auto grid max-w-3xl gap-8">
      <div className="grid gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><CircleHelp className="size-6 shrink-0 text-primary" aria-hidden />Hilfe</h1>
        <p className="text-muted-foreground">Kurze Anleitungen und Antworten zur Bedienung von Reisefloh.</p>
        <Link href="/?start" className="flex w-fit items-center gap-2 rounded-full border bg-muted/30 px-3 py-2 text-sm font-medium hover:bg-muted">
          <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
          App-Vorstellung ansehen
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="help-search">Hilfe durchsuchen</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="help-search" type="search" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zum Beispiel: Kalender oder Abrechnung" />
        </div>
      </div>
      <p className="text-sm text-muted-foreground" role="status">
        {resultCount === 0 ? "Keine passenden Ergebnisse. Versuchen Sie einen anderen Suchbegriff." : `${resultCount} Themen gefunden.`}
      </p>
      {visibleGuides.length > 0 && (
        <section className="grid gap-4" aria-labelledby="guides-heading">
          <h2 id="guides-heading" className="flex items-center gap-2 text-xl font-semibold">
            <BookOpen className="size-5 text-primary" aria-hidden />
            Anleitungen
          </h2>
          {visibleGuides.map(({ icon: Icon, ...guide }) => (
            <article key={guide.title} className="grid gap-2 rounded-lg border p-4">
              <h3 className="flex items-center gap-2 font-medium">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                {guide.title}
              </h3>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {guide.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </article>
          ))}
        </section>
      )}
      {visibleQuestions.length > 0 && (
        <section className="grid gap-4" aria-labelledby="questions-heading">
          <h2 id="questions-heading" className="flex items-center gap-2 text-xl font-semibold">
            <BadgeHelp className="size-5 text-primary" aria-hidden />
            Häufige Fragen
          </h2>
          {visibleQuestions.map(({ icon: Icon, ...item }) => (
            <details key={item.question} className="rounded-lg border p-4 text-sm">
              <summary className="flex cursor-pointer items-center gap-2 font-medium">
                <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                {item.question}
              </summary>
              <p className="mt-2">{item.answer}</p>
            </details>
          ))}
        </section>
      )}
      <section className="grid justify-items-start gap-2" aria-labelledby="request-heading">
        <h2 id="request-heading" className="flex items-center gap-2 text-xl font-semibold">
          <MessageSquare className="size-5 text-primary" aria-hidden />
          Anfrage senden
        </h2>
        <p className="text-sm text-muted-foreground">Sie haben eine Frage, einen Hinweis oder möchten die Abrechnungs-Excel Ihres ZfsL hochladen?</p>
        <div className="flex flex-wrap gap-2">
          <RequestDialog defaultType="template-request" label="Abrechnungs-Excel für mein ZfsL hochladen" />
          <RequestDialog />
        </div>
      </section>
    </div>
  );
}
